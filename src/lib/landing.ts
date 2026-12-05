export const landingTitle = "Jhon Mejía · Entrenamiento personalizado";
export const landingDescription =
  "Entrena con un plan hecho para ti y el acompañamiento de Jhon Mejía.";

export function landingMarkup(phone?: string) {
  const whatsapp = phone?.replace(/[+()\s-]/g, "") || "";
  const contact = /^[1-9][0-9]{7,14}$/.test(whatsapp)
    ? `https://wa.me/${whatsapp}?text=Hola%2C%20Jhon.%20Me%20interesa%20tu%20asesor%C3%ADa.`
    : null;
  return `
    <a class="promo-skip" href="#contenido">Saltar al contenido</a>
    <header class="promo-header">
      <a class="promo-brand" href="/" aria-label="Jhon Mejía, inicio"><span aria-hidden="true">JM</span><strong>Jhon Mejía<small>Fitness Coach</small></strong></a>
      <a class="promo-login" href="/login">Entrar a mi portal <span aria-hidden="true">↗</span></a>
    </header>
    <main id="contenido">
      <section class="promo-hero">
        <div class="promo-hero-inner">
          <p class="promo-kicker">Asesoría personalizada</p>
          <h1>Entrena con<br><em>Jhon Mejía.</em></h1>
          <p>Una rutina adaptada a tu objetivo, guía de alimentación y acompañamiento para seguir tu progreso.</p>
          ${
            contact
              ? `<a class="promo-action" href="${contact}">Consultar por WhatsApp <span aria-hidden="true">↗</span></a>`
              : '<p class="promo-contact-note">El contacto de WhatsApp estará disponible pronto.</p>'
          }
        </div>
      </section>
      <section class="promo-coaching" aria-labelledby="asesoria">
        <h2 id="asesoria">Tu asesoría incluye</h2>
        <div class="promo-grid">
          <article><h3>Entrenamiento</h3><p>Consulta qué entrenar cada día, con las series y los ejercicios de tu plan.</p></article>
          <article><h3>Alimentación</h3><p>Ten a mano la guía de comidas y porciones que Jhon prepare para ti.</p></article>
          <article><h3>Seguimiento</h3><p>Registra tus resultados cada mes y agenda una llamada para revisarlos con Jhon.</p></article>
        </div>
      </section>
    </main>
    <footer class="promo-footer"><strong>Jhon Mejía · Fitness Coach</strong><a href="/login">Acceso de asesorados</a></footer>`;
}
