
import React, { useEffect, useRef } from 'react';
import { LogEntry } from '../types';

interface TerminalProps {
  logs: LogEntry[];
}

const Terminal: React.FC<TerminalProps> = ({ logs }) => {
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  return (
    <div className="glass h-full rounded-xl flex flex-col overflow-hidden font-mono text-sm">
      <div className="bg-slate-800/80 px-4 py-2 border-b border-cyan-500/20 flex items-center gap-2">
        <div className="w-3 h-3 rounded-full bg-red-500/50" />
        <div className="w-3 h-3 rounded-full bg-yellow-500/50" />
        <div className="w-3 h-3 rounded-full bg-green-500/50" />
        <span className="ml-2 text-xs text-slate-400 uppercase tracking-tighter">System Terminal v2026.4</span>
      </div>
      <div 
        ref={scrollRef}
        className="flex-1 p-4 overflow-y-auto space-y-2 scrollbar-hide"
      >
        {logs.map((log) => (
          <div key={log.id} className="flex gap-2 group animate-in fade-in slide-in-from-left-2 duration-300">
            <span className="text-slate-500 shrink-0">[{log.timestamp.toLocaleTimeString()}]</span>
            <span className={`shrink-0 ${
              log.source === 'SYSTEM' ? 'text-yellow-500' :
              log.source === 'USER' ? 'text-cyan-400' : 'text-blue-400'
            }`}>
              {log.source}:
            </span>
            <span className={`${
              log.type === 'error' ? 'text-red-400' :
              log.type === 'success' ? 'text-green-400' :
              log.type === 'warning' ? 'text-orange-300' : 'text-slate-300'
            } break-words`}>
              {log.message}
            </span>
          </div>
        ))}
        {logs.length === 0 && (
          <div className="text-slate-600 italic">No system events logged...</div>
        )}
      </div>
    </div>
  );
};

export default Terminal;
