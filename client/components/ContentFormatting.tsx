import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { extractFencedCodeBlock, parseMarkdownTable } from '../utils/uiHelpers';
import { NeonIcon } from './NeonIcon';

function CodeBlock({ lang, code }: { lang: string | null; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="code-block-wrap">
      <div className="code-block-head">
        <span className="font-mono uppercase tracking-wider text-[10px] text-[#8b94a8]">
          {lang || 'code'}
        </span>
        <button
          type="button"
          className="inline-flex items-center gap-1 text-[11px] text-[#8b94a8] hover:text-[#4fc3f7] transition-colors cursor-pointer"
          onClick={handleCopy}
          aria-label="Скопировать код"
        >
          <NeonIcon name={copied ? 'check' : 'copy'} color={copied ? 'green' : 'cyan'} size={12} />
          <span>{copied ? 'Скопировано' : 'Копировать'}</span>
        </button>
      </div>
      <pre className="code-block font-mono text-xs">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIdx) {
      tokens.push(text.slice(lastIdx, match.index));
    }
    const raw = match[0];
    if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code
          key={key++}
          className="font-mono text-[0.9em] px-1.5 py-0.5 rounded bg-[#0a0e14] border border-[#2a3040] text-[#4fc3f7]"
        >
          {raw.slice(1, -1)}
        </code>
      );
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(
        <strong key={key++} className="font-semibold text-[#f3f6fc]">
          {raw.slice(2, -2)}
        </strong>
      );
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push(
        <em key={key++} className="italic text-[#d5deee]">
          {raw.slice(1, -1)}
        </em>
      );
    }
    lastIdx = pattern.lastIndex;
  }

  if (lastIdx < text.length) {
    tokens.push(text.slice(lastIdx));
  }
  return tokens;
}

function renderProseBlock(block: string, baseKey: number): React.ReactNode {
  const lines = block.split('\n');
  const nodes: React.ReactNode[] = [];
  let i = 0;
  let k = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      nodes.push(<div key={`${baseKey}-sp-${k++}`} className="h-2" />);
      i++;
      continue;
    }

    const table = parseMarkdownTable(lines, i);
    if (table) {
      nodes.push(
        <div key={`${baseKey}-tbl-${k++}`} className="md-table-wrap">
          <table className="md-table">
            <thead>
              <tr>
                {table.headers.map((h, hi) => (
                  <th key={hi} style={{ textAlign: table.alignments[hi] }}>
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci} style={{ textAlign: table.alignments[ci] }}>
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      i = table.nextIndex;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      nodes.push(
        <blockquote
          key={`${baseKey}-qt-${k++}`}
          className="border-l-2 border-[#4fc3f7] pl-3 py-1 my-1.5 bg-[#0d121b] rounded-r-lg text-[#cbd5e1] text-xs space-y-1"
        >
          {quoteLines.map((ql, qi) => (
            <p key={qi} className="m-0 leading-relaxed">
              {renderInline(ql)}
            </p>
          ))}
        </blockquote>
      );
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const cls =
        level === 1
          ? 'text-base font-bold text-[#f3f6fc] mt-2 mb-1'
          : level === 2
            ? 'text-[15px] font-bold text-[#e8ecf3] mt-1.5 mb-0.5'
            : 'text-sm font-semibold text-[#cbd5e1] mt-1';
      nodes.push(
        <div key={`${baseKey}-h-${k++}`} className={cls}>
          {renderInline(headingMatch[2])}
        </div>
      );
      i++;
      continue;
    }

    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      nodes.push(
        <ul key={`${baseKey}-ul-${k++}`} className="list-disc pl-5 space-y-1 my-1">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ''));
        i++;
      }
      nodes.push(
        <ol key={`${baseKey}-ol-${k++}`} className="list-decimal pl-5 space-y-1 my-1">
          {items.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    nodes.push(
      <p key={`${baseKey}-p-${k++}`} className="leading-relaxed whitespace-pre-wrap m-0">
        {renderInline(line)}
      </p>
    );
    i++;
  }

  return <React.Fragment key={baseKey}>{nodes}</React.Fragment>;
}

export function RichContent({ text, className = '' }: { text: string; className?: string }) {
  if (!text) return null;
  const parts = text.split(/(```[\s\S]*?```)/g);
  return (
    <div className={`space-y-1.5 ${className}`.trim()}>
      {parts.map((part, idx) => {
        if (part.startsWith('```') && part.endsWith('```') && part.length >= 6) {
          const { lang, code } = extractFencedCodeBlock(part);
          return <CodeBlock key={idx} lang={lang} code={code} />;
        }
        return renderProseBlock(part, idx);
      })}
    </div>
  );
}

export function ZoomableImage({
  src,
  alt,
  caption,
  maxHeightClass = 'max-h-72',
}: {
  src: string;
  alt: string;
  caption?: string | null;
  maxHeightClass?: string;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <>
      <figure className="bg-[#0d0f14] border border-[#2a3040] rounded-xl p-2 group">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="relative block w-full cursor-zoom-in rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4fc3f7]"
          title="Открыть изображение на весь экран"
          aria-label={`Увеличить изображение: ${alt}`}
        >
          <img
            src={src}
            alt={alt}
            referrerPolicy="no-referrer"
            className={`${maxHeightClass} mx-auto rounded-lg transition-transform duration-150 group-hover:scale-[1.01]`}
          />
          <span className="mt-1.5 flex items-center justify-center gap-1 text-[11px] text-[#8b94a8] opacity-80 group-hover:text-[#4fc3f7] transition-colors">
            <NeonIcon name="search" color="cyan" size={12} />
            Нажмите, чтобы увеличить
          </span>
        </button>
        {caption && <figcaption className="text-xs text-[#8b94a8] text-center mt-1">{caption}</figcaption>}
      </figure>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="modal-bg"
            role="dialog"
            aria-modal="true"
            aria-label={alt}
            onClick={() => setOpen(false)}
          >
            <div
              className="relative max-w-[94vw] max-h-[92vh] flex flex-col items-center gap-3 p-3 rounded-2xl bg-[#0d0f14]/95 border border-[#353d52] shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-full flex items-center justify-between gap-3">
                <span className="text-xs text-[#8b94a8] truncate max-w-[75vw]">{caption || alt}</span>
                <button
                  type="button"
                  className="lbt-btn text-xs min-h-[34px] py-1 px-2.5"
                  onClick={() => setOpen(false)}
                  aria-label="Закрыть просмотр"
                >
                  <NeonIcon name="x" color="cyan" size={14} />
                  Закрыть (Esc)
                </button>
              </div>
              <img
                src={src}
                alt={alt}
                referrerPolicy="no-referrer"
                className="max-w-[90vw] max-h-[80vh] object-contain rounded-xl"
              />
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
