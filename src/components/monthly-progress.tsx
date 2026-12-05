"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { saveMonthlyProgress } from "@/app/coaching-actions";
import type { ProgressEntry } from "@/lib/coaching";
import type { Row } from "@/lib/domain";
import { ActionForm, Field, Modal } from "./ui";
import { Upload } from "./editors";

const monthLabel = new Intl.DateTimeFormat("es-CO", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const poses = { front: "Frente", side: "Perfil", back: "Espalda" };
const measures = [
  ["waist", "Cintura"],
  ["chest", "Pecho"],
  ["hip", "Cadera"],
] as const;

export function MonthlyProgress({
  clientId,
  month,
  entries,
  photos,
}: {
  clientId: string;
  month: string;
  entries: ProgressEntry[];
  photos: Row[];
}) {
  const router = useRouter();
  const current = entries.find((entry) => entry.month === month);
  return (
    <section className="card monthly-progress">
      <div className="coaching-card-heading">
        <div>
          <h2>Ficha mensual</h2>
          <p className="muted">
            {monthLabel.format(new Date(`${month}-01T12:00:00Z`))}
          </p>
        </div>
        {current && (
          <Modal
            title="Subir foto del mes"
            trigger={
              <span className="btn btn-quiet">Agregar o cambiar foto</span>
            }
          >
            <Upload kind="photo" clientId={clientId} />
          </Modal>
        )}
      </div>
      <ActionForm
        action={(form) => saveMonthlyProgress(clientId, form)}
        label="Guardar ficha mensual"
        onSuccess={() => router.refresh()}
      >
        <div className="form-grid">
          <Field
            name="weight"
            label="Peso (kg)"
            type="number"
            required
            min={0.1}
            step="0.1"
            value={current?.weight ?? undefined}
          />
          {measures.map(([key, label]) => (
            <Field
              key={key}
              name={key}
              label={`${label} (cm)`}
              type="number"
              min={0.1}
              step="0.1"
              value={current?.[key] ?? undefined}
            />
          ))}
        </div>
        <label className="field">
          <span>Resultados y notas del mes</span>
          <textarea
            name="results"
            defaultValue={current?.results || ""}
            maxLength={2000}
            rows={3}
          />
        </label>
      </ActionForm>
      {entries.length > 0 && (
        <div className="monthly-history">
          <h3>Comparar meses</h3>
          {entries.map((entry) => (
            <details key={entry.month} className="history-row">
              <summary>
                {monthLabel.format(new Date(`${entry.month}-01T12:00:00Z`))} ·{" "}
                {entry.weight} kg
              </summary>
              <p>
                {measures
                  .filter(([key]) => entry[key] !== null)
                  .map(([key, label]) => `${label} ${entry[key]} cm`)
                  .join(" · ")}
              </p>
              {entry.results && (
                <p className="coaching-prose">{entry.results}</p>
              )}
              <div className="coaching-link-row">
                {photos
                  .filter((photo) => photo.progress_month === entry.month)
                  .map((photo) => (
                    <Link
                      key={photo.id}
                      href={`/api/files/${photo.id}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      Ver{" "}
                      {poses[photo.pose as keyof typeof poses]?.toLowerCase()}
                    </Link>
                  ))}
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
