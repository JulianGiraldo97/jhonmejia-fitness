"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { approvePlanDocument } from "@/app/coaching-actions";
import type { DocumentSection, PlanDocument } from "@/lib/coaching";
import { weekdays, type ActionResult, type Row } from "@/lib/domain";
import { Notice } from "./ui";

const emptySection = (page = 1): DocumentSection => ({
  page,
  weekday: null,
  body: "",
});

async function extractSections(fileId: string) {
  const response = await fetch(`/api/files/${fileId}?extract=1`, {
    cache: "no-store",
  });
  if (!response.ok)
    throw new Error(
      "No se pudo leer el PDF. Comprueba que siga adjunto al plan.",
    );
  const [pdfjs, worker, buffer] = await Promise.all([
    import("pdfjs-dist"),
    import("pdfjs-dist/build/pdf.worker.min.mjs"),
    response.arrayBuffer(),
  ]);
  // Load the lightweight text reader only on demand in the staff browser.
  Object.assign(globalThis, { pdfjsWorker: worker });
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    disableFontFace: true,
    useSystemFonts: false,
  });
  const sections: DocumentSection[] = [];
  try {
    const pdf = await task.promise;
    for (
      let page = 1;
      page <= Math.min(pdf.numPages, 64) && sections.length < 64;
      page++
    ) {
      const pdfPage = await pdf.getPage(page);
      const content = await pdfPage.getTextContent();
      const paragraph = content.items
        .flatMap((item) =>
          "str" in item ? [item.str + (item.hasEOL ? "\n" : " ")] : [],
        )
        .join("")
        .trim();
      for (let start = 0; start < paragraph.length && sections.length < 64; ) {
        const cap = Math.min(start + 1150, paragraph.length);
        const lastBreak = paragraph.lastIndexOf(" ", cap);
        const end =
          cap === paragraph.length || lastBreak < start + 600 ? cap : lastBreak;
        const body = paragraph.slice(start, end).trim();
        if (body) sections.push({ page, weekday: null, body });
        start = end;
      }
    }
    return sections;
  } finally {
    await task.destroy();
  }
}
export function PlanDocumentEditor({
  planId,
  files,
  published,
}: {
  planId: string;
  files: Row[];
  published?: PlanDocument;
}) {
  const router = useRouter();
  const [fileId, setFileId] = useState(published?.fileId || files[0]?.id || "");
  const [sections, setSections] = useState(published?.sections || []);
  const [notice, setNotice] = useState<ActionResult | null>(null);
  const [busy, start] = useTransition();
  if (!files.length)
    return (
      <p className="help">
        Adjunta un PDF para habilitarlo como fuente del chat.
      </p>
    );
  const selectedId = files.some((file) => file.id === fileId)
    ? fileId
    : files[0].id;
  function changeSection(index: number, patch: Partial<DocumentSection>) {
    setSections((draft) =>
      draft.map((section, position) =>
        position === index ? { ...section, ...patch } : section,
      ),
    );
  }
  return (
    <details className="plan-document-editor">
      <summary>
        {published
          ? "Revisar PDF publicado para el chat"
          : "Preparar PDF para el chat"}
      </summary>
      <label className="field">
        <span>PDF que usará el asesorado</span>
        <select
          disabled={busy}
          value={selectedId}
          onChange={(event) => {
            const selected = event.target.value;
            setFileId(selected);
            setSections(
              published?.fileId === selected ? published.sections : [],
            );
            setNotice(null);
          }}
        >
          {files.map((file) => (
            <option key={file.id} value={file.id}>
              {String(file.name)}
            </option>
          ))}
        </select>
      </label>
      <div className="coaching-link-row">
        <button
          type="button"
          className="btn btn-quiet"
          disabled={!selectedId || busy}
          onClick={() =>
            start(async () => {
              try {
                const draft = await extractSections(selectedId);
                setSections(draft.length ? draft : [emptySection()]);
                setNotice({
                  ok: true,
                  message: draft.length
                    ? "Revisa el texto y elige los días que correspondan antes de publicar."
                    : "Pega el texto del documento escaneado para que el asistente pueda consultarlo.",
                });
              } catch (error) {
                setNotice({
                  ok: false,
                  message:
                    error instanceof Error
                      ? error.message
                      : "No se pudo extraer el texto. Puedes pegarlo en una sección.",
                });
              }
            })
          }
        >
          {busy ? "Procesando…" : "Leer el PDF"}
        </button>
        <button
          type="button"
          className="btn btn-quiet"
          disabled={busy || sections.length >= 64}
          onClick={() =>
            setSections((draft) => [
              ...draft,
              emptySection(draft.at(-1)?.page ?? 1),
            ])
          }
        >
          Agregar sección de texto
        </button>
      </div>
      {sections.length > 0 && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            start(async () => {
              const result = await approvePlanDocument(
                planId,
                selectedId,
                sections.filter((section) => section.body.trim()),
              );
              setNotice(result);
              if (result.ok) router.refresh();
            });
          }}
        >
          {sections.map((section, index) => (
            <fieldset
              key={index}
              className="plan-document-section"
              disabled={busy}
            >
              <legend>Sección {index + 1}</legend>
              <div className="form-grid">
                <label className="field">
                  <span>Página</span>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={section.page}
                    onChange={(event) =>
                      changeSection(index, { page: Number(event.target.value) })
                    }
                    required
                  />
                </label>
                <label className="field">
                  <span>Día de la semana</span>
                  <select
                    value={section.weekday ?? ""}
                    onChange={(event) =>
                      changeSection(index, {
                        weekday: event.target.value
                          ? Number(event.target.value)
                          : null,
                      })
                    }
                  >
                    <option value="">Todos los días</option>
                    {weekdays.map((label, n) => (
                      <option key={label} value={n + 1}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="field">
                <span>Texto de la sección</span>
                <textarea
                  value={section.body}
                  rows={4}
                  maxLength={1200}
                  onChange={(event) =>
                    changeSection(index, { body: event.target.value })
                  }
                />
              </label>
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() =>
                  setSections((draft) => draft.filter((_, i) => i !== index))
                }
              >
                Quitar sección
              </button>
            </fieldset>
          ))}
          <button
            className="btn btn-primary"
            disabled={
              busy ||
              !selectedId ||
              !sections.some((section) => section.body.trim())
            }
          >
            Publicar para el chat
          </button>
        </form>
      )}
      <Notice result={notice} />
    </details>
  );
}
