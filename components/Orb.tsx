
import React, { useEffect, useState } from 'react';

interface OrbProps {
  isListening: boolean;
  isSpeaking: boolean;
}

const Orb: React.FC<OrbProps> = ({ isListening, isSpeaking }) => {
  const [rotation, setRotation] = useState(0);

  useEffect(() => {
    let animationFrame: number;
    const animate = () => {
      setRotation(prev => (prev + 1) % 360);
      animationFrame = requestAnimationFrame(animate);
    };
    animate();
    return () => cancelAnimationFrame(animationFrame);
  }, []);

  return (
    <div className="relative flex items-center justify-center w-64 h-64">
      {/* Outer Ring */}
      <div 
        className={`absolute inset-0 border-2 border-dashed border-cyan-500/30 rounded-full transition-transform duration-1000`}
        style={{ transform: `rotate(${rotation}deg)` }}
      />
      
      {/* Middle Ring */}
      <div 
        className={`absolute inset-4 border border-cyan-400/20 rounded-full transition-transform duration-1000`}
        style={{ transform: `rotate(-${rotation * 1.5}deg)` }}
      />

      {/* Core Orb */}
      <div className={`
        relative w-32 h-32 rounded-full flex items-center justify-center
        transition-all duration-500 transform
        ${isSpeaking ? 'scale-110 shadow-[0_0_50px_rgba(6,182,212,0.6)]' : 'scale-100'}
        ${isListening ? 'bg-cyan-900/40' : 'bg-slate-900/80'}
      `}>
        {/* Pulsing Visualizer Effect */}
        <div className={`
          absolute inset-0 rounded-full border-2 border-cyan-400
          ${isSpeaking ? 'animate-ping opacity-75' : 'opacity-0'}
        `} />
        
        <div className={`
          w-24 h-24 rounded-full bg-gradient-to-br from-cyan-400 to-blue-600
          flex items-center justify-center blur-sm opacity-60
        `} />
        
        <div className="absolute inset-0 flex items-center justify-center">
            <div className={`w-12 h-12 rounded-full bg-cyan-100/20 blur-md ${isListening ? 'animate-pulse' : ''}`} />
        </div>

        {/* Inner Tech Lines */}
        <div className="absolute inset-0 flex items-center justify-center opacity-40">
            <div className="w-full h-[1px] bg-cyan-400 transform rotate-45" />
            <div className="w-full h-[1px] bg-cyan-400 transform -rotate-45" />
        </div>
      </div>

      {/* Status Text */}
      <div className="absolute -bottom-12 font-mono text-xs tracking-widest text-cyan-400 uppercase">
        {isSpeaking ? 'Speaking' : isListening ? 'Listening' : 'Ready'}
      </div>
    </div>
  );
};

export default Orb;
