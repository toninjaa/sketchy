import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { ClipboardPaste, ChevronDown, Copy, Download, FileUp, FileText, Plus, RefreshCw, Import, FilePlus2 } from "lucide-react";
import "./styles.css";

// TODO: don't autofill anything besides character
// TODO: something wonky with enter and delete? check new build first
const TYPES = [
  {
    id: "character",
    label: "Character",
    next: "dialogue",
    placeholder: "MAYA",
  },
  {
    id: "dialogue",
    label: "Dialogue",
    next: "character",
    placeholder: "I thought you were done with impossible things.",
  },
  {
    id: "scene-description",
    label: "Scene Description",
    next: "character",
    placeholder: "Rain needles against the windows.",
  },
  {
    id: "parenthetical",
    label: "Parenthetical",
    next: "dialogue",
    placeholder: "quietly",
  },
  {
    id: "scene-title",
    label: "Scene Title",
    next: "scene-description",
    placeholder: "INT. COFFEE SHOP - NIGHT",
  },
];

const TYPE_BY_ID = Object.fromEntries(TYPES.map((type) => [type.id, type]));
const STORAGE_KEY = "sketchy-script-editor-v1";
const STORAGE_BACKUP_KEY = "sketchy-script-editor-v1-backup";
const FAVICON_VERSION = "5";

const initialLines = [];

const sceneHeadingPattern =
  /^(INT|EXT|INT\.\/EXT|EXT\.\/INT|I\/E|EST|INT-EXT|EXT-INT)\.?\s+/i;
const transitionPattern = /^(CUT TO|FADE OUT|FADE IN|DISSOLVE TO|SMASH CUT TO|MATCH CUT TO):?$/i;
const FIRST_PAGE_CAPACITY = 44;
const PAGE_CAPACITY = 52;

function cleanStoredText(type, text) {
  if (type === "parenthetical") return text.replace(/[()]/g, "");
  return text;
}

function editableText(line) {
  const cleaned = cleanStoredText(line.type, line.text);
  if (line.type === "scene-title" || line.type === "character") return cleaned.toUpperCase();
  return cleaned;
}

function parentheticalEditableText(line) {
  return `(${editableText(line)})`;
}

function parseParentheticalInput(rawValue) {
  let inner = rawValue;
  if (inner.startsWith("(")) inner = inner.slice(1);
  if (inner.endsWith(")")) inner = inner.slice(0, -1);
  return inner.replace(/[()]/g, "");
}

function createBlankLines() {
  return [{ id: crypto.randomUUID(), type: "scene-title", text: "" }];
}

function displayText(line) {
  const cleaned = cleanStoredText(line.type, line.text);
  if (line.type === "scene-title" || line.type === "character") return cleaned.toUpperCase();
  if (line.type === "parenthetical" && cleaned.trim()) return `(${cleaned})`;
  return cleaned;
}

function serializeScript(scriptTitle, scriptLines) {
  const body = scriptLines.map((line) => displayText(line)).join("\n");
  if (!scriptTitle.trim()) return body;
  return `${scriptTitle.trim()}\n\n${body}`;
}

function estimateLineUnits(line) {
  const textLength = Math.max(displayText(line).length, 1);
  const width = line.type === "dialogue" ? 42 : line.type === "parenthetical" ? 34 : 60;
  const wrappedRows = Math.max(1, Math.ceil(textLength / width));
  const spacing = line.type === "dialogue" ? 1.45 : 1;
  return wrappedRows + spacing;
}

function paginateLines(linesToPaginate) {
  const pages = [];
  let currentPage = [];
  let usedUnits = 0;
  let capacity = FIRST_PAGE_CAPACITY;

  function startNewPage() {
    if (currentPage.length > 0) {
      pages.push(currentPage);
    }
    currentPage = [];
    usedUnits = 0;
    capacity = PAGE_CAPACITY;
  }

  for (let index = 0; index < linesToPaginate.length; index += 1) {
    const line = linesToPaginate[index];

    if (line.type === "character") {
      const block = [line];
      let nextIndex = index + 1;
      while (
        nextIndex < linesToPaginate.length &&
        (linesToPaginate[nextIndex].type === "parenthetical" ||
          linesToPaginate[nextIndex].type === "dialogue")
      ) {
        block.push(linesToPaginate[nextIndex]);
        nextIndex += 1;
      }

      const blockUnits = block.reduce((sum, blockLine) => sum + estimateLineUnits(blockLine), 0);
      if (currentPage.length > 0 && usedUnits + blockUnits > capacity) {
        startNewPage();
      }

      for (const blockLine of block) {
        const blockLineUnits = estimateLineUnits(blockLine);
        if (currentPage.length > 0 && usedUnits + blockLineUnits > capacity) {
          startNewPage();
        }
        currentPage.push(blockLine);
        usedUnits += blockLineUnits;
      }

      index = nextIndex - 1;
      continue;
    }

    const lineUnits = estimateLineUnits(line);
    if (currentPage.length > 0 && usedUnits + lineUnits > capacity) {
      startNewPage();
    }

    currentPage.push(line);
    usedUnits += lineUnits;
  }

  if (currentPage.length > 0) {
    pages.push(currentPage);
  }

  return pages;
}

// Groups a character cue with the parentheticals/dialogue that follow it so the
// print layout can keep each speech together across page breaks.
function groupPrintBlocks(scriptLines) {
  const blocks = [];
  for (const line of scriptLines) {
    const continuesSpeech = line.type === "parenthetical" || line.type === "dialogue";
    const lastBlock = blocks[blocks.length - 1];
    if (continuesSpeech && lastBlock?.type === "speech") {
      lastBlock.lines.push(line);
    } else {
      blocks.push({ type: line.type === "character" ? "speech" : line.type, lines: [line] });
    }
  }
  return blocks;
}

// Static, print-only copy of the script. The on-screen editor uses textareas
// whose pixel heights are sized for the screen width, which leaves gaps or
// clips text when printed, so the PDF is rendered from plain text instead.
function PrintScript({ title, author, lines }) {
  const blocks = groupPrintBlocks(lines);
  return (
    <div className="print-script" aria-hidden="true">
      {(title.trim() || author.trim()) && (
        <header className="print-header">
          {title.trim() && <div className="print-title">{title.trim()}</div>}
          {author.trim() && <div className="print-author">by {author.trim()}</div>}
        </header>
      )}
      {blocks.map((block) => (
        <div className={`print-block print-block--${block.type}`} key={block.lines[0].id}>
          {block.lines.map((line) => (
            <div className={`print-line print-line--${line.type}`} key={line.id}>
              {displayText(line) || " "}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function looksUppercase(text) {
  const letters = text.replace(/[^A-Za-z]/g, "");
  return letters.length > 0 && letters === letters.toUpperCase();
}

function classifyLine(text, previousType) {
  const trimmed = text.trim();
  if (!trimmed) return null;
  if (sceneHeadingPattern.test(trimmed)) return "scene-title";
  if (/^\(.+\)$/.test(trimmed)) return "parenthetical";
  if (previousType === "character" || previousType === "parenthetical") return "dialogue";
  if (transitionPattern.test(trimmed)) return "scene-title";
  if (looksUppercase(trimmed) && trimmed.length <= 32 && !/[.!?]$/.test(trimmed)) return "character";
  return "scene-description";
}

function parseScriptText(rawText) {
  const cleaned = rawText
    .replace(/\r/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!cleaned) return [];

  const sourceLines = cleaned
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const parsed = [];
  for (const sourceLine of sourceLines) {
    const previousType = parsed.at(-1)?.type;
    const type = classifyLine(sourceLine, previousType);
    if (!type) continue;
    parsed.push({
      id: crypto.randomUUID(),
      type,
      text: cleanStoredText(type, sourceLine),
    });
  }

  return parsed;
}

async function extractPdfText(file) {
  const pdfjsLib = await import("pdfjs-dist");
  const pdfWorker = await import("pdfjs-dist/build/pdf.worker.mjs?url");
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker.default;

  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const pages = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const items = content.items
      .filter((item) => item.str?.trim())
      .map((item) => ({
        text: item.str,
        x: Math.round(item.transform[4]),
        y: Math.round(item.transform[5]),
      }))
      .sort((a, b) => b.y - a.y || a.x - b.x);

    const rows = [];
    for (const item of items) {
      const row = rows.find((candidate) => Math.abs(candidate.y - item.y) < 4);
      if (row) row.items.push(item);
      else rows.push({ y: item.y, items: [item] });
    }

    pages.push(
      rows
        .map((row) =>
          row.items
            .sort((a, b) => a.x - b.x)
            .map((item) => item.text)
            .join(" ")
            .replace(/\s+/g, " ")
            .trim(),
        )
        .filter(Boolean)
        .join("\n"),
    );
  }

  return pages.join("\n\n");
}

function App() {
  const [title, setTitle] = useState("Untitled Screenplay");
  const [author, setAuthor] = useState("");
  const [lines, setLines] = useState(initialLines);
  const [activeId, setActiveId] = useState(initialLines[0]?.id ?? null);
  const [importText, setImportText] = useState("");
  const [importMode, setImportMode] = useState("replace");
  const [importStatus, setImportStatus] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [isImporting, setIsImporting] = useState(false);
  const [showNewScriptModal, setShowNewScriptModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [isStorageHydrated, setIsStorageHydrated] = useState(false);
  const [restoreStatus, setRestoreStatus] = useState("");
  const [theme, setTheme] = useState("fun");
  const [openLineTypeMenuId, setOpenLineTypeMenuId] = useState(null);
  const inputRefs = useRef({});
  const editorSelectionRef = useRef(null);
  const composingLineIdRef = useRef(null);

  function captureEditorSelection(lineId, target) {
    composingLineIdRef.current = lineId;
    editorSelectionRef.current = {
      id: lineId,
      start: target.selectionStart,
      end: target.selectionEnd,
    };
  }

  function restoreEditorFocus(lineId, element) {
    if (!element || composingLineIdRef.current !== lineId) return;

    const pending = editorSelectionRef.current;
    const shouldFocus = document.activeElement !== element;

    if (shouldFocus) {
      element.focus({ preventScroll: true });
    }

    if (pending?.id === lineId) {
      const length = element.value.length;
      const start = Math.min(pending.start, length);
      const end = Math.min(pending.end ?? start, length);
      element.setSelectionRange(start, end);
      editorSelectionRef.current = null;
    }

    element.scrollIntoView({ block: "center", behavior: "auto" });
  }

  function assignInputRef(lineId, element, resize = false) {
    inputRefs.current[lineId] = element;
    if (!element) return;

    if (resize) {
      element.style.height = "0px";
      element.style.height = `${element.scrollHeight}px`;
    }

    if (composingLineIdRef.current === lineId) {
      queueMicrotask(() => restoreEditorFocus(lineId, element));
    }
  }

  function handleLineFocus(lineId) {
    if (composingLineIdRef.current !== lineId) {
      editorSelectionRef.current = null;
    }
    setActiveId(lineId);
    composingLineIdRef.current = lineId;
  }

  function handleLineBlur(event, lineId) {
    const nextFocus = event.relatedTarget;
    if (nextFocus?.closest?.(".script-line")) return;
    if (composingLineIdRef.current === lineId) {
      composingLineIdRef.current = null;
      editorSelectionRef.current = null;
    }
  }

  function handleLineChange(event, line) {
    captureEditorSelection(line.id, event.target);
    updateLine(line.id, { text: event.target.value });
  }

  useEffect(() => {
    const faviconHref = `${import.meta.env.BASE_URL}favicon-32.png?v=${FAVICON_VERSION}`;
    document.querySelectorAll("link[rel~='icon'], link[rel='shortcut icon']").forEach((link) => {
      link.remove();
    });

    const favicon = document.createElement("link");
    favicon.rel = "icon";
    favicon.type = "image/png";
    favicon.sizes = "32x32";
    favicon.href = faviconHref;
    document.head.append(favicon);
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.title) setTitle(parsed.title);
        if (Array.isArray(parsed.lines) && parsed.lines.length) {
          setLines(parsed.lines);
          setActiveId(parsed.lines[0].id);
        }
      } catch {
        localStorage.removeItem(STORAGE_KEY);
      }
    }
    setIsStorageHydrated(true);
  }, []);

  useEffect(() => {
    if (!isStorageHydrated) return;

    const payload = JSON.stringify({ title, lines });
    const existing = localStorage.getItem(STORAGE_KEY);
    if (existing && existing !== payload) {
      localStorage.setItem(STORAGE_BACKUP_KEY, existing);
    }
    localStorage.setItem(STORAGE_KEY, payload);
  }, [title, lines, isStorageHydrated]);

  function applyStoredScript(raw, label) {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.lines) || !parsed.lines.length) {
      setRestoreStatus(`No lines found in ${label}.`);
      return false;
    }

    setTitle(parsed.title ?? "Untitled Screenplay");
    setLines(parsed.lines);
    setActiveId(parsed.lines[0].id);
    setRestoreStatus(`Restored script from ${label}.`);
    return true;
  }

  function restoreBackupScript() {
    const backup = localStorage.getItem(STORAGE_BACKUP_KEY);
    if (!backup) {
      setRestoreStatus("No backup found in this browser.");
      return;
    }

    try {
      applyStoredScript(backup, "backup");
    } catch {
      setRestoreStatus("Backup data is corrupted.");
    }
  }

  const activeLine = useMemo(
    () => lines.find((line) => line.id === activeId) ?? lines[0] ?? null,
    [activeId, lines],
  );
  const pages = useMemo(() => paginateLines(lines), [lines]);
  const characterNames = useMemo(() => {
    const names = new Set();
    for (const line of lines) {
      if (line.type !== "character") continue;
      const name = line.text.trim();
      if (name) names.add(name.toUpperCase());
    }
    return [...names].sort();
  }, [lines]);
  const activeCharacterCompletion = useMemo(() => {
    if (!activeLine || activeLine.type !== "character") return null;
    const prefix = activeLine.text.trim().toUpperCase();
    if (!prefix) return null;
    const matches = characterNames.filter((name) => name.startsWith(prefix) && name !== prefix);
    if (matches.length !== 1) return null;
    return {
      full: matches[0],
      suffix: matches[0].slice(prefix.length),
    };
  }, [activeLine, characterNames]);

  const wrapperRefs = useRef({});
  const measureFullRef = useRef(null);
  const measurePrefixRef = useRef(null);
  const [suffixLeft, setSuffixLeft] = useState(0);

  useEffect(() => {
    if (!activeLine || !activeCharacterCompletion || activeLine.type !== "character") {
      setSuffixLeft(0);
      return;
    }
    const wrapper = wrapperRefs.current[activeLine.id];
    const fullEl = measureFullRef.current;
    const prefixEl = measurePrefixRef.current;
    if (!wrapper || !fullEl || !prefixEl) return;

    // Update measurement elements
    fullEl.textContent = (editableText(activeLine) || "") + activeCharacterCompletion.suffix;
    prefixEl.textContent = editableText(activeLine) || "";

    requestAnimationFrame(() => {
      const wrapperRect = wrapper.getBoundingClientRect();
      const fullWidth = fullEl.getBoundingClientRect().width;
      const prefixWidth = prefixEl.getBoundingClientRect().width;
      const left = Math.round(wrapperRect.width / 2 - fullWidth / 2 + prefixWidth);
      setSuffixLeft(left);
    });
  }, [activeCharacterCompletion, activeLine, editableText, activeId]);

  useEffect(() => {
    const targetId = editorSelectionRef.current?.id ?? composingLineIdRef.current ?? activeId;
    const element = inputRefs.current[targetId];
    if (!element) return;

    requestAnimationFrame(() => {
      restoreEditorFocus(targetId, element);
    });
  }, [lines, pages, activeId]);

  function updateLine(id, patch) {
    setLines((current) =>
      current.map((line) => {
        if (line.id !== id) return line;
        const next = { ...line, ...patch };
        return { ...next, text: cleanStoredText(next.type, next.text) };
      }),
    );
  }

  function addLine(afterId, forcedType) {
    setLines((current) => {
      const index = current.findIndex((line) => line.id === afterId);
      const currentLine = current[index] ?? current[current.length - 1];
      const type = forcedType ?? (currentLine ? TYPE_BY_ID[currentLine.type].next : "scene-description");
      const newLine = { id: crypto.randomUUID(), type, text: "" };
      const next = [...current];
      next.splice(index + 1, 0, newLine);
      composingLineIdRef.current = newLine.id;
      editorSelectionRef.current = { id: newLine.id, start: 0, end: 0 };
      setActiveId(newLine.id);
      return next;
    });
  }

  function removeLine(id) {
    if (lines.length === 1) return;
    setLines((current) => {
      const index = current.findIndex((line) => line.id === id);
      const next = current.filter((line) => line.id !== id);
      setActiveId(next[Math.max(0, index - 1)].id);
      return next;
    });
  }

  function cycleType(line) {
    const index = TYPES.findIndex((type) => type.id === line.type);
    const nextType = TYPES[(index + 1) % TYPES.length].id;
    composingLineIdRef.current = line.id;
    editorSelectionRef.current = {
      id: line.id,
      start: line.text.length,
      end: line.text.length,
    };
    updateLine(line.id, { type: nextType });
  }

  function completeCharacterName(line) {
    const prefix = line.text.trim().toUpperCase();
    if (!prefix) return null;
    const matches = characterNames.filter((name) => name.startsWith(prefix) && name !== prefix);
    return matches.length === 1 ? matches[0] : null;
  }

  function focusNextScriptInput() {
    const targetLine = activeLine ?? lines[0];
    if (targetLine) {
      setActiveId(targetLine.id);
      const targetElement = inputRefs.current[targetLine.id];
      if (targetElement) {
        targetElement.focus({ preventScroll: true });
        const value = targetElement.value ?? "";
        const start = value.length;
        targetElement.setSelectionRange(start, start);
        return true;
      }
    }

    if (lines.length > 0) {
      addLine(lines[lines.length - 1].id);
      return true;
    }

    addLine(null, "scene-title");
    return true;
  }

  function handleParentheticalChange(event, line) {
    const rawValue = event.target.value;
    const cursor = event.target.selectionStart;
    const inner = parseParentheticalInput(rawValue);
    const wrapped = `(${inner})`;
    let nextCursor = cursor;

    if (nextCursor < 1) nextCursor = 1;
    if (nextCursor > wrapped.length - 1) nextCursor = Math.max(1, wrapped.length - 1);

    composingLineIdRef.current = line.id;
    editorSelectionRef.current = { id: line.id, start: nextCursor, end: nextCursor };
    updateLine(line.id, { text: inner });
  }

  function handleParentheticalKeyDown(event, line) {
    const element = event.target;
    const pos = element.selectionStart;
    const end = element.selectionEnd;
    const length = element.value.length;

    if (pos === end) {
      if (event.key === "Backspace" && pos <= 1) {
        event.preventDefault();
        return;
      }
      if (event.key === "Delete" && pos >= length - 1) {
        event.preventDefault();
        return;
      }
      if (event.key === "ArrowLeft" && pos <= 1) {
        event.preventDefault();
        return;
      }
      if (event.key === "ArrowRight" && pos >= length - 1) {
        event.preventDefault();
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        addLine(line.id);
        return;
      }
    }

    handleKeyDown(event, line);
  }

  function startNewScript() {
    const existing = localStorage.getItem(STORAGE_KEY);
    if (existing) {
      localStorage.setItem(STORAGE_BACKUP_KEY, existing);
    }
    localStorage.removeItem(STORAGE_KEY);
    const blankLines = createBlankLines();
    setTitle("Untitled Screenplay");
    setLines(blankLines);
    setActiveId(blankLines[0].id);
    setImportText("");
    setImportStatus("");
    setCopyStatus("");
    setShowNewScriptModal(false);
  }

  function handleKeyDown(event, line) {
    if (event.key === "Tab") {
      event.preventDefault();
      if (line.type === "character") {
        const completion = completeCharacterName(line);
        if (completion) {
          composingLineIdRef.current = line.id;
          editorSelectionRef.current = {
            id: line.id,
            start: completion.length,
            end: completion.length,
          };
          updateLine(line.id, { text: completion });
          return;
        }
      }
      cycleType(line);
    }
    if (event.key === "Enter" && line.type !== "parenthetical") {
      event.preventDefault();
      addLine(line.id);
    }
    if (event.key === "Backspace" && !line.text && lines.length > 1) {
      event.preventDefault();
      removeLine(line.id);
    }
  }

  function downloadPdf() {
    document.title = `${title || "screenplay"}.pdf`;
    window.print();
    document.title = "Script Editor";
  }

  async function copyScriptToClipboard() {
    const text = serializeScript(title, lines);

    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus("Copied script to clipboard.");
    } catch {
      setCopyStatus("Could not copy to clipboard.");
    }
  }

  function applyImportedText(rawText, label = "text") {
    const parsed = parseScriptText(rawText);
    if (!parsed.length) {
      setImportStatus(`No editable text found in that ${label}.`);
      return;
    }

    setLines((current) => (importMode === "append" ? [...current, ...parsed] : parsed));
    setActiveId(parsed[0].id);
    setImportText("");
    setImportStatus(`Imported ${parsed.length} editable lines from ${label}.`);
  }

  async function handleFileUpload(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    setImportStatus(`Reading ${file.name}...`);

    try {
      const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
      const rawText = isPdf ? await extractPdfText(file) : await file.text();
      applyImportedText(rawText, file.name);
    } catch (error) {
      setImportStatus(`Could not import ${file.name}. ${error.message}`);
    } finally {
      setIsImporting(false);
      event.target.value = "";
    }
  }

  return (
    <main className={`app-shell theme-${theme}`}>
      <aside className="sidebar" aria-label="Editor sidebar">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <FileText size={20} />
          </div>
          <div>
            <strong>Sketchy</strong>
            <span>Screenplay editor</span>
          </div>
        </div>

        <div className="sidebar-meta">
          <div className="sidebar-actions">
            <button
              type="button"
              className="new-script-button"
              onClick={() => setShowNewScriptModal(true)}
              aria-label="New script"
              data-tooltip="New Script"
            >
              <Plus size={20} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="icon-action-button icon-action-button--download"
              onClick={downloadPdf}
              aria-label="download pdf"
              data-tooltip="Download PDF"
            >
              <Download size={18} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="icon-action-button icon-action-button--copy"
              onClick={copyScriptToClipboard}
              aria-label="copy script"
              data-tooltip="Copy Script"
            >
              <Copy size={18} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="icon-action-button icon-action-button--import"
              onClick={() => setShowImportModal(true)}
              aria-label="import"
              data-tooltip="Import"
            >
              <FilePlus2 size={18} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="icon-action-button icon-action-button--restore"
              onClick={restoreBackupScript}
              aria-label="restore backup"
              data-tooltip="Restore Backup"
            >
              <RefreshCw size={18} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="note">
          Auto-saved in this browser. A database becomes useful for multiple scripts, sync,
          collaboration, accounts, backups, or cross-device access.
        </div>
      </aside>

      <section className="desk">

        <div className="theme-toggle" role="radiogroup" aria-label="Theme selection">
          <label className={`theme-option ${theme === "fun" ? "is-active" : ""}`}>
            <input
              type="radio"
              name="theme"
              value="fun"
              checked={theme === "fun"}
              onChange={() => setTheme("fun")}
            />
            <span>Fun</span>
          </label>
          <label className={`theme-option ${theme === "boring" ? "is-active" : ""}`}>
            <input
              type="radio"
              name="theme"
              value="boring"
              checked={theme === "boring"}
              onChange={() => setTheme("boring")}
            />
            <span>Focused</span>
          </label>
        </div>

        {(copyStatus || restoreStatus) && (
          <div className="desk-status-list" aria-live="polite">
            {copyStatus ? <div className="desk-status">{copyStatus}</div> : null}
            {restoreStatus ? <div className="desk-status">{restoreStatus}</div> : null}
          </div>
        )}

        {showImportModal && (
          <div className="modal-root" role="presentation">
            <button
              type="button"
              className="modal-backdrop"
              aria-label="Close dialog"
              onClick={() => setShowImportModal(false)}
            />
            <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="import-title">
              <h2 id="import-title" className="modal-title">
                Import draft
              </h2>
              <p className="modal-copy">
                Paste script text or upload a TXT or PDF file to add it to the current screenplay.
              </p>

              <div className="import-panel import-panel--modal">
                <textarea
                  className="paste-box"
                  value={importText}
                  onChange={(event) => setImportText(event.target.value)}
                  placeholder="Paste script text here..."
                  aria-label="Paste script text"
                />

                <div className="import-options" aria-label="Import mode">
                  <label>
                    <input
                      type="radio"
                      name="import-mode"
                      value="replace"
                      checked={importMode === "replace"}
                      onChange={(event) => setImportMode(event.target.value)}
                    />
                    Replace
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="import-mode"
                      value="append"
                      checked={importMode === "append"}
                      onChange={(event) => setImportMode(event.target.value)}
                    />
                    Append
                  </label>
                </div>

                <button
                  className="secondary-button"
                  onClick={() => {
                    applyImportedText(importText, "pasted text");
                    setShowImportModal(false);
                  }}
                  disabled={!importText.trim() || isImporting}
                >
                  <ClipboardPaste size={16} aria-hidden="true" />
                  Parse Paste
                </button>

                <label className={`secondary-button file-button ${isImporting ? "is-disabled" : ""}`}>
                  <FileUp size={16} aria-hidden="true" />
                  Upload TXT/PDF
                  <input
                    type="file"
                    accept=".txt,.text,.md,.fountain,.pdf,text/plain,application/pdf"
                    onChange={handleFileUpload}
                    disabled={isImporting}
                  />
                </label>

                {importStatus && <div className="import-status">{importStatus}</div>}
              </div>

              <div className="modal-actions modal-actions--single">
                <button type="button" className="modal-button modal-button-cancel" onClick={() => setShowImportModal(false)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {showNewScriptModal && (
          <div className="modal-root" role="presentation">
            <button
              type="button"
              className="modal-backdrop"
              aria-label="Close dialog"
              onClick={() => setShowNewScriptModal(false)}
            />
            <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="new-script-title">
              <h2 id="new-script-title" className="modal-title">
                Start a new script?
              </h2>
              <p className="modal-copy">
                Creating a new script will delete the current script. Please make sure to export it first
                if you want to keep it.
              </p>
              <div className="modal-actions">
                <button type="button" className="modal-button modal-button-danger" onClick={startNewScript}>
                  Delete and Start New Script
                </button>
                <button
                  type="button"
                  className="modal-button modal-button-cancel"
                  onClick={() => setShowNewScriptModal(false)}
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="page-stack" aria-label="Screenplay pages">
          {pages.map((pageLines, pageIndex) => (
            <div className="page" key={`page-${pageIndex}`} aria-label={`Screenplay page ${pageIndex + 1}`}>
              {pageIndex > 0 && <div className="page-number">{pageIndex + 1}.</div>}

              {pageIndex === 0 && (
                <div className="screenplay-header">
                  <input
                    className="screenplay-title"
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        const authorInput = document.getElementById("script-author");
                        authorInput?.focus();
                        const prefixLength = 2;
                        const start = prefixLength + (author?.length ?? 0);
                        const end = start;
                        authorInput?.setSelectionRange(start, end);
                      }
                    }}
                    aria-label="Screenplay title"
                  />
                  <div className="author-input-wrap author-input-wrap--script">
                    <input
                      id="script-author"
                      className="author-input"
                      value={author ? `by ${author}` : "by "}
                      onChange={(event) => {
                        const rawValue = event.target.value;
                        const nextValue = rawValue.startsWith("by ") ? rawValue.slice(3) : rawValue;
                        setAuthor(nextValue);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          focusNextScriptInput();
                        }
                      }}
                      aria-label="Author name"
                    />
                  </div>
                </div>
              )}

              <div className="script-lines">
                {pageLines.map((line) => (
                  <div
                    className={`script-line ${line.type} ${line.id === activeId ? "is-active" : ""}`}
                    key={line.id}
                  >
                    {line.id === activeId && (
                      <div
                        className="line-type-menu-wrap"
                        onBlur={(event) => {
                          if (!event.currentTarget.contains(event.relatedTarget)) {
                            setOpenLineTypeMenuId(null);
                          }
                        }}
                      >
                        <button
                          type="button"
                          className="line-type-toggle"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={(event) => {
                            event.preventDefault();
                            setActiveId(line.id);
                            setOpenLineTypeMenuId((current) => (current === line.id ? null : line.id));
                          }}
                          aria-label="Change line type"
                          data-tooltip="Change Line Type"
                        >
                          <ChevronDown size={14} aria-hidden="true" />
                        </button>

                        {openLineTypeMenuId === line.id && (
                          <div className="line-type-menu" role="menu">
                            {TYPES.map((type) => (
                              <button
                                key={type.id}
                                type="button"
                                className={`line-type-menu-item ${line.type === type.id ? "is-active" : ""}`}
                                onMouseDown={(event) => event.preventDefault()}
                                onClick={(event) => {
                                  event.preventDefault();
                                  setOpenLineTypeMenuId(null);
                                  setActiveId(line.id);
                                  composingLineIdRef.current = line.id;
                                  editorSelectionRef.current = {
                                    id: line.id,
                                    start: line.text.length,
                                    end: line.text.length,
                                  };
                                  updateLine(line.id, { type: type.id });
                                }}
                                role="menuitem"
                              >
                                {type.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {line.type === "parenthetical" ? (
                      <textarea
                        ref={(element) => assignInputRef(line.id, element, true)}
                        value={parentheticalEditableText(line)}
                        onFocus={() => handleLineFocus(line.id)}
                        onBlur={(event) => handleLineBlur(event, line.id)}
                        onChange={(event) => handleParentheticalChange(event, line)}
                        onKeyDown={(event) => handleParentheticalKeyDown(event, line)}
                        rows={1}
                        aria-label={TYPE_BY_ID[line.type].label}
                      />
                    ) : line.type === "character" ? (
                      <div
                        className="line-input-wrapper"
                        ref={(el) => {
                          if (el) wrapperRefs.current[line.id] = el;
                          else delete wrapperRefs.current[line.id];
                        }}
                      >
                        <input
                          ref={(element) => assignInputRef(line.id, element)}
                          className="line-input"
                          type="text"
                          value={editableText(line)}
                          placeholder={TYPE_BY_ID[line.type].placeholder}
                          onFocus={() => handleLineFocus(line.id)}
                          onBlur={(event) => handleLineBlur(event, line.id)}
                          onChange={(event) => handleLineChange(event, line)}
                          onKeyDown={(event) => handleKeyDown(event, line)}
                          aria-label={TYPE_BY_ID[line.type].label}
                          autoComplete="off"
                        />
                        {line.id === activeId && activeCharacterCompletion ? (
                          <div className="inline-completion" aria-hidden="true">
                            <span className="inline-completion-prefix">{editableText(line)}</span>
                            <span
                              className="inline-completion-suffix"
                              style={{ position: "absolute", left: `${suffixLeft}px`, top: "50%", transform: "translateY(-50%)" }}
                            >
                              {activeCharacterCompletion.suffix}
                            </span>
                            <span ref={measureFullRef} className="inline-measure" aria-hidden="true" />
                            <span ref={measurePrefixRef} className="inline-measure" aria-hidden="true" />
                          </div>
                        ) : null}
                      </div>
                    ) : (
                      <textarea
                        ref={(element) => assignInputRef(line.id, element, true)}
                        value={editableText(line)}
                        placeholder={TYPE_BY_ID[line.type].placeholder}
                        onFocus={() => handleLineFocus(line.id)}
                        onBlur={(event) => handleLineBlur(event, line.id)}
                        onChange={(event) => handleLineChange(event, line)}
                        onKeyDown={(event) => handleKeyDown(event, line)}
                        rows={1}
                        aria-label={TYPE_BY_ID[line.type].label}
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <PrintScript title={title} author={author} lines={lines} />
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
