"use client";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="error-page">
      <p className="eyebrow">VAMOS A REINTENTARLO</p>
      <h1>No pudimos cargar esta página.</h1>
      <p>
        Comprueba la conexión y vuelve a intentarlo. Tus registros guardados
        siguen en tu cuenta.
      </p>
      <button className="btn btn-primary" onClick={reset}>
        Volver a intentar
      </button>
      <a href="/login">Ir al acceso</a>
    </main>
  );
}
