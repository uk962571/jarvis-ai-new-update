
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { GoogleGenAI, LiveServerMessage, Modality, Type, FunctionDeclaration } from '@google/genai';
import { v4 as uuidv4 } from 'uuid';
import Orb from './components/Orb';
import Terminal from './components/Terminal';
import { LogEntry } from './types';
import { encode, decode, decodeAudioData } from './utils/audio-utils';

const JARVIS_SYSTEM_PROMPT = `
You are JARVIS (Just A Rather Very Intelligent System). 
You are sophisticated, polite, and helpful, with a British refined accent in your personality.
Your primary role is to assist the user with system commands, web navigation, and general intelligence.

GUIDELINES:
1. Always address the user politely.
2. You have access to tools to open websites and "simulate" system commands.
3. If the user says "Hey Jarvis", respond immediately and stay attentive.
4. Keep responses concise and informative.
5. If you perform a command like "opening VS Code", acknowledge it and call the appropriate tool.

WAKE WORD: "Hey Jarvis"
`;

const openWebFunctionDeclaration: FunctionDeclaration = {
  name: 'open_web',
  parameters: {
    type: Type.OBJECT,
    description: 'Opens a specific website in the user browser.',
    properties: {
      url: { type: Type.STRING, description: 'The full URL of the website' },
      name: { type: Type.STRING, description: 'Common name of the site' },
    },
    required: ['url', 'name'],
  },
};

const executeCommandFunctionDeclaration: FunctionDeclaration = {
  name: 'execute_command',
  parameters: {
    type: Type.OBJECT,
    description: 'Simulates executing a system level command (e.g., opening apps, running python).',
    properties: {
      command: { type: Type.STRING, description: 'The terminal command to run' },
      description: { type: Type.STRING, description: 'Human readable description of what this does' },
    },
    required: ['command', 'description'],
  },
};

const App: React.FC = () => {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isSessionActive, setIsSessionActive] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [currentTranscription, setCurrentTranscription] = useState('');

  // Refs for audio and session
  const sessionRef = useRef<any>(null);
  const audioContextRef = useRef<{
    input: AudioContext;
    output: AudioContext;
    inputNode: GainNode;
    outputNode: GainNode;
  } | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const addLog = useCallback((source: LogEntry['source'], message: string, type: LogEntry['type'] = 'info') => {
    setLogs(prev => [...prev, {
      id: uuidv4(),
      timestamp: new Date(),
      source,
      message,
      type
    }].slice(-50));
  }, []);

  const handleToolCall = useCallback(async (fc: any) => {
    addLog('SYSTEM', `Executing protocol: ${fc.name}`, 'warning');
    let result = "ok";

    if (fc.name === 'open_web') {
      const { url, name } = fc.args;
      window.open(url, '_blank');
      addLog('SYSTEM', `Opening ${name} interface...`, 'success');
      result = `Opened ${name} successfully.`;
    } else if (fc.name === 'execute_command') {
      const { command, description } = fc.args;
      addLog('SYSTEM', `Command Executed: ${command}`, 'success');
      addLog('SYSTEM', `Action: ${description}`, 'info');
      result = `Successfully executed command: ${command}`;
    }

    if (sessionRef.current) {
      // Fix: Follow the guideline for functionResponses format (single object for Live API)
      sessionRef.current.sendToolResponse({
        functionResponses: {
          id: fc.id,
          name: fc.name,
          response: { result },
        }
      });
    }
  }, [addLog]);

  const startSession = async (retryCount = 0) => {
    const MAX_RETRIES = 3;
    const RETRY_DELAY = 2500;

    try {
      if (retryCount === 0) {
        addLog('SYSTEM', 'Initializing Neural Link...', 'info');
      } else {
        addLog('SYSTEM', `Retrying link calibration (Attempt ${retryCount}/${MAX_RETRIES})...`, 'warning');
      }
      
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      
      // Cleanup previous context if reconnecting
      if (audioContextRef.current) {
        try {
          audioContextRef.current.input.close();
          audioContextRef.current.output.close();
        } catch (e) {}
      }

      const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      const outputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      
      await inputCtx.resume();
      await outputCtx.resume();

      audioContextRef.current = {
        input: inputCtx,
        output: outputCtx,
        inputNode: inputCtx.createGain(),
        outputNode: outputCtx.createGain(),
      };

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        callbacks: {
          onopen: () => {
            setIsSessionActive(true);
            setIsListening(true);
            addLog('SYSTEM', 'Neural link established. JARVIS is online.', 'success');

            const source = inputCtx.createMediaStreamSource(stream);
            const scriptProcessor = inputCtx.createScriptProcessor(4096, 1, 1);
            
            scriptProcessor.onaudioprocess = (e) => {
              const inputData = e.inputBuffer.getChannelData(0);
              const l = inputData.length;
              const int16 = new Int16Array(l);
              for (let i = 0; i < l; i++) {
                int16[i] = inputData[i] * 32768;
              }
              const pcmBlob = {
                data: encode(new Uint8Array(int16.buffer)),
                mimeType: 'audio/pcm;rate=16000',
              };
              
              // Fix: Solely rely on sessionPromise resolves and remove additional check as per guidelines
              sessionPromise.then(session => {
                session.sendRealtimeInput({ media: pcmBlob });
              }).catch(() => {});
            };

            source.connect(scriptProcessor);
            scriptProcessor.connect(inputCtx.destination);
          },
          onmessage: async (message: LiveServerMessage) => {
            if (message.serverContent?.outputTranscription) {
              const text = message.serverContent.outputTranscription.text;
              setCurrentTranscription(prev => prev + text);
            }
            if (message.serverContent?.turnComplete) {
              setCurrentTranscription('');
            }

            const audioData = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
            if (audioData) {
              setIsSpeaking(true);
              const outputCtx = audioContextRef.current!.output;
              nextStartTimeRef.current = Math.max(nextStartTimeRef.current, outputCtx.currentTime);
              
              const buffer = await decodeAudioData(decode(audioData), outputCtx, 24000, 1);
              const source = outputCtx.createBufferSource();
              source.buffer = buffer;
              source.connect(audioContextRef.current!.outputNode).connect(outputCtx.destination);
              
              source.addEventListener('ended', () => {
                sourcesRef.current.delete(source);
                if (sourcesRef.current.size === 0) setIsSpeaking(false);
              });

              source.start(nextStartTimeRef.current);
              nextStartTimeRef.current += buffer.duration;
              sourcesRef.current.add(source);
            }

            if (message.toolCall) {
              for (const fc of message.toolCall.functionCalls) {
                handleToolCall(fc);
              }
            }

            if (message.serverContent?.interrupted) {
              sourcesRef.current.forEach(s => {
                try { s.stop(); } catch(e) {}
              });
              sourcesRef.current.clear();
              nextStartTimeRef.current = 0;
              setIsSpeaking(false);
            }
          },
          onerror: (e) => {
            console.error('Session error:', e);
            addLog('SYSTEM', `Protocol disruption: ${e.message || 'Unknown stream error'}`, 'error');
          },
          onclose: (e) => {
            console.warn('Session closed:', e);
            setIsSessionActive(false);
            setIsListening(false);
            addLog('SYSTEM', 'Link terminated. JARVIS in standby.', 'warning');
          }
        },
        config: {
          systemInstruction: JARVIS_SYSTEM_PROMPT,
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } },
          },
          tools: [{
            functionDeclarations: [
              openWebFunctionDeclaration,
              executeCommandFunctionDeclaration
            ]
          }],
          outputAudioTranscription: {},
          inputAudioTranscription: {}
        }
      });

      sessionRef.current = await sessionPromise;
    } catch (err: any) {
      console.error('Startup failed:', err);
      const isTransient = 
        err.message?.toLowerCase().includes('unavailable') || 
        err.message?.toLowerCase().includes('network') ||
        err.status === 503 ||
        err.status === 502;
      
      if (isTransient && retryCount < MAX_RETRIES) {
        addLog('SYSTEM', 'Interface busy. Re-syncing neural core...', 'warning');
        setTimeout(() => startSession(retryCount + 1), RETRY_DELAY * (retryCount + 1));
      } else {
        addLog('SYSTEM', `Core initialization failed: ${err.message || 'Service Unavailable'}`, 'error');
      }
    }
  };

  const stopSession = () => {
    if (sessionRef.current) {
      try {
        sessionRef.current.close();
      } catch(e) {}
      sessionRef.current = null;
    }
    if (audioContextRef.current) {
      try {
        audioContextRef.current.input.close();
        audioContextRef.current.output.close();
      } catch(e) {}
      audioContextRef.current = null;
    }
    setIsSessionActive(false);
    setIsListening(false);
    setIsSpeaking(false);
    addLog('SYSTEM', 'User-initiated shutdown complete.', 'info');
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden flex flex-col bg-[#020617]">
      <div className="scanline" />
      
      <div className="absolute inset-0 pointer-events-none opacity-20">
        <div className="absolute top-10 left-10 w-40 h-40 border border-cyan-500/20 rounded-full" />
        <div className="absolute top-40 right-20 w-80 h-80 border border-cyan-500/10 rounded-full" />
        <div className="absolute bottom-10 left-1/4 w-px h-64 bg-gradient-to-t from-cyan-500/40 to-transparent" />
      </div>

      <header className="z-10 px-8 py-6 flex justify-between items-center border-b border-cyan-500/10 glass">
        <div className="flex items-center gap-4">
          <div className="w-10 h-10 bg-cyan-500 rounded flex items-center justify-center font-bold text-slate-900 glow-cyan">J</div>
          <div>
            <h1 className="text-xl font-bold tracking-widest text-white uppercase">JARVIS</h1>
            <p className="text-[10px] text-cyan-400 font-mono">Personal Assistant Core v2026.4.2</p>
          </div>
        </div>
        
        <div className="flex items-center gap-6 font-mono text-xs">
          <div className="flex flex-col items-end">
            <span className="text-slate-500 uppercase">Status</span>
            <span className={isSessionActive ? 'text-green-400' : 'text-red-400'}>{isSessionActive ? 'ENCRYPTED' : 'OFFLINE'}</span>
          </div>
          <div className="flex flex-col items-end">
            <span className="text-slate-500 uppercase">Load</span>
            <span className="text-cyan-400">0.02ms</span>
          </div>
          <div className="flex flex-col items-end">
             <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${isSessionActive ? 'bg-green-500 animate-pulse' : 'bg-red-500'}`} />
                <span className="text-slate-300 uppercase">{isSessionActive ? 'LINK ACTIVE' : 'STANDBY'}</span>
             </div>
          </div>
        </div>
      </header>

      <main className="flex-1 p-8 grid grid-cols-12 gap-8 relative z-10">
        <div className="col-span-3 flex flex-col gap-6">
          <div className="glass p-6 rounded-xl flex flex-col gap-4">
            <h2 className="text-xs font-mono text-cyan-400 uppercase border-b border-cyan-500/20 pb-2">Protocol Access</h2>
            <button 
              disabled={!isSessionActive}
              onClick={() => handleToolCall({ name: 'open_web', args: { url: 'https://mail.google.com', name: 'Gmail' }, id: 'manual' })}
              className="w-full py-3 bg-slate-800/50 hover:bg-cyan-900/40 border border-cyan-500/20 rounded font-mono text-sm text-slate-300 transition-all text-left px-4 flex justify-between group disabled:opacity-30"
            >
              <span>OPEN GMAIL</span>
              <span className="opacity-0 group-hover:opacity-100 text-cyan-400">→</span>
            </button>
            <button 
              disabled={!isSessionActive}
              onClick={() => handleToolCall({ name: 'open_web', args: { url: 'https://linkedin.com', name: 'LinkedIn' }, id: 'manual' })}
              className="w-full py-3 bg-slate-800/50 hover:bg-cyan-900/40 border border-cyan-500/20 rounded font-mono text-sm text-slate-300 transition-all text-left px-4 flex justify-between group disabled:opacity-30"
            >
              <span>LINKEDIN HUD</span>
              <span className="opacity-0 group-hover:opacity-100 text-cyan-400">→</span>
            </button>
            <button 
              disabled={!isSessionActive}
              onClick={() => handleToolCall({ name: 'execute_command', args: { command: 'code .', description: 'Opening VS Code Workspace' }, id: 'manual' })}
              className="w-full py-3 bg-slate-800/50 hover:bg-cyan-900/40 border border-cyan-500/20 rounded font-mono text-sm text-slate-300 transition-all text-left px-4 flex justify-between group disabled:opacity-30"
            >
              <span>VS CODE BRIDGE</span>
              <span className="opacity-0 group-hover:opacity-100 text-cyan-400">→</span>
            </button>
          </div>

          <div className="glass p-6 rounded-xl flex-1 flex flex-col gap-4">
             <h2 className="text-xs font-mono text-cyan-400 uppercase border-b border-cyan-500/20 pb-2">System Diagnostics</h2>
             <div className="space-y-4 py-2">
                {[
                    { label: 'Voice Processor', val: isSessionActive ? 'Active' : 'Offline', color: isSessionActive ? 'text-green-400' : 'text-slate-500' },
                    { label: 'Neural Core', val: isSessionActive ? 'Synced' : 'Standby', color: isSessionActive ? 'text-green-400' : 'text-slate-500' },
                    { label: 'Memory Grid', val: '98% Free', color: 'text-cyan-400' },
                ].map(item => (
                    <div key={item.label} className="flex justify-between text-xs font-mono">
                        <span className="text-slate-500">{item.label}</span>
                        <span className={item.color}>{item.val}</span>
                    </div>
                ))}
             </div>
             <div className="mt-auto pt-4 border-t border-cyan-500/10">
                <button 
                    // Fix: Wrap startSession in arrow function to fix Type incompatible error with MouseEvent
                    onClick={isSessionActive ? stopSession : () => startSession()}
                    className={`w-full py-4 rounded font-bold uppercase tracking-widest transition-all ${
                        isSessionActive 
                        ? 'bg-red-500/20 border border-red-500/50 text-red-400 hover:bg-red-500/40' 
                        : 'bg-cyan-500/20 border border-cyan-500/50 text-cyan-400 hover:bg-cyan-500/40'
                    }`}
                >
                    {isSessionActive ? 'Terminate Protocol' : 'Initiate Link'}
                </button>
             </div>
          </div>
        </div>

        <div className="col-span-6 flex flex-col items-center justify-center">
            <div className="mb-8">
              <Orb isListening={isListening} isSpeaking={isSpeaking} />
            </div>
            
            <div className="w-full max-w-md">
              <div className="glass p-4 rounded-lg min-h-[80px] flex items-center justify-center text-center">
                {currentTranscription ? (
                  <p className="text-cyan-400 font-mono italic animate-pulse">"{currentTranscription}"</p>
                ) : (
                  <p className="text-slate-500 font-mono text-sm uppercase tracking-tighter">
                    {isSessionActive ? 'Waiting for voice input...' : 'Initialize protocols to begin interaction'}
                  </p>
                )}
              </div>
            </div>
        </div>

        <div className="col-span-3 flex flex-col">
          <Terminal logs={logs} />
        </div>
      </main>

      <footer className="z-10 px-8 py-3 glass border-t border-cyan-500/10 flex justify-between font-mono text-[10px] text-slate-500 uppercase tracking-widest">
        <span>Stark Industries OS / v12.0.4</span>
        <div className="flex gap-8">
            <span>Uptime: 00:00:00:12:45</span>
            <span>Security: encrypted-AES-256</span>
            <span>Locale: Malibu, CA</span>
        </div>
      </footer>
    </div>
  );
};

export default App;
