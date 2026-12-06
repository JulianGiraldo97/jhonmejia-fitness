"use client";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Dumbbell,
  Utensils,
  Scale,
  Flame,
  Target,
  UsersRound,
  CalendarCheck,
  MessageSquare,
  Wallet,
  CheckCircle2,
  Sparkles,
  TrendingUp,
  Clock,
  Play,
  ChevronRight,
  Camera,
  Gift,
} from "lucide-react";
import { Empty, Modal } from "./ui";
import { InviteForm } from "./editors";
import {
  adherence,
  currentPlan,
  dayInZone,
  weekday,
  formatDate,
  type Workspace,
  type Row,
} from "@/lib/domain";
export function Metric({
  icon: Icon,
  label,
  value,
  detail,
  accent = false,
}: {
  icon: typeof Scale;
  label: string;
  value: React.ReactNode;
  detail: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <article className={`metric ${accent ? "metric-accent" : ""}`}>
      <span className="metric-icon">
        <Icon size={22} />
      </span>
      <span className="metric-label">{label}</span>
      <strong>{value}</strong>
      <span className="metric-detail">{detail}</span>
    </article>
  );
}
export function CardTitle({
  title,
  href,
  label = "Ver más",
}: {
  title: string;
  href?: string;
  label?: string;
}) {
  return (
    <div className="card-title">
      <h2>{title}</h2>
      {href && (
        <Link href={href}>
          {label}
          <ArrowRight size={15} />
        </Link>
      )}
    </div>
  );
}
export function ProgressChart({
  records,
  field = "weight",
  unit,
}: {
  records: Row[];
  field?: string;
  unit?: string;
}) {
  const rows = [...records]
    .filter((r) => Number(r[field]) > 0)
    .sort((a, b) => String(a.day).localeCompare(String(b.day)))
    .slice(-12);
  if (!rows.length)
    return (
      <Empty
        title="Cada avance cuenta"
        description="Registra tus medidas para empezar a ver tu evolución."
      />
    );
  const values = rows.map((r) => Number(r[field])),
    min = Math.max(0, Math.min(...values) - 2),
    max = Math.max(...values) + 2;
  const points = values.map((v, i) => [
    48 + i * (480 / Math.max(1, values.length - 1)),
    160 - ((v - min) / (max - min)) * 125,
  ]);
  const line = points.map((p) => p.join(",")).join(" ");
  return (
    <div className="progress-chart">
      <svg
        viewBox="0 0 570 210"
        role="img"
        aria-label={`Evolución: ${values.join(", ")}`}
      >
        <defs>
          <linearGradient id={`fill-${field}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ffe500" stopOpacity=".32" />
            <stop offset="100%" stopColor="#ffe500" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <line
              x1="48"
              y1={35 + i * 42}
              x2="538"
              y2={35 + i * 42}
              stroke="#eceeea"
              strokeDasharray="4 4"
            />
            <text x="5" y={40 + i * 42} fill="#56614c" fontSize="12">
              {(max - (i * (max - min)) / 3).toFixed(1)}
            </text>
          </g>
        ))}
        <polygon
          points={`48,175 ${line} ${points.at(-1)![0]},175`}
          fill={`url(#fill-${field})`}
        />
        <polyline
          points={line}
          fill="none"
          stroke="#e3c700"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        {points.map(([x, y], i) => (
          <g key={i}>
            <circle
              cx={x}
              cy={y}
              r={i === points.length - 1 ? 5 : 4}
              fill={i === points.length - 1 ? "#111" : "#e3c700"}
            >
              <title>{`${String(rows[i].day)}: ${values[i]}`}</title>
            </circle>
            <text
              x={x}
              y="200"
              textAnchor="middle"
              fill="#56614c"
              fontSize="11"
            >
              {String(rows[i].day).slice(5)}
            </text>
          </g>
        ))}
      </svg>
      <div className="chart-caption">
        <span>{rows.length} registros</span>
        <strong>
          {values.at(-1)}{" "}
          {unit ||
            (field === "body_fat"
              ? "%"
              : ["chest", "waist", "hip", "arm", "leg"].includes(field)
                ? "cm"
                : "kg")}
        </strong>
      </div>
    </div>
  );
}
export function Dashboard({ data, base }: { data: Workspace; base: string }) {
  const staff = data.profile.role !== "client",
    today = dayInZone(data.profile.timezone),
    client = data.clients[0];
  const active = data.clients.filter((c) => c.status === "active"),
    pending = data.checkIns.filter((c) => !c.reviewed_at),
    unread = data.messages.filter(
      (m) => m.sender_id !== data.profile.id && !m.read_at,
    ),
    overdue = data.payments.filter(
      (p) => p.status !== "paid" && String(p.due_on) < today,
    );
  if (!staff && !client)
    return (
      <Empty
        title="Tu asesoría está por comenzar"
        description="Jhon completará tu perfil y te asignará tus primeros planes."
      />
    );
  const progress = client
      ? adherence(data.plans, data.logs, client.id, today)
      : null,
    measure: Row | null | undefined = client
      ? [
          ...data.measurements.filter((m) => m.client_id === client.id),
          ...(data.monthlyProgress || []).map((entry) => ({ ...entry, id: entry.month })),
        ]
          .sort((a, b) => String(b.day).localeCompare(String(a.day)))[0]
      : null;
  const training = client
      ? currentPlan(data.plans, client.id, "training", today)
      : null,
    nutrition = client
      ? currentPlan(data.plans, client.id, "nutrition", today)
      : null;
  const routine = training?.data.days.find((d) => d.day === weekday(today)),
    menu = nutrition?.data.days.find((d) => d.day === weekday(today));
  return (
    <>
      <div className="dashboard-eyebrow">
        <span>
          <span className="yellow-dot" />
          {staff
            ? "TU EQUIPO. TU PROPÓSITO."
            : "UN DÍA MÁS CERCA DE TU OBJETIVO."}
        </span>
        <span>
          {new Intl.DateTimeFormat("es", {
            weekday: "long",
            day: "numeric",
            month: "long",
            timeZone: data.profile.timezone,
          }).format(new Date())}
        </span>
      </div>
      <section className="hero-banner">
        <div className="hero-copy">
          <p className="eyebrow">
            {staff
              ? "BIENVENIDO A TU CENTRO DE COACHING"
              : "BIENVENIDO DE NUEVO"}
          </p>
          <h1>
            {staff ? (
              <>
                HAZ QUE TU
                <br />
                TEAM <em>EVOLUCIONE.</em>
              </>
            ) : (
              <>
                ¡VAMOS POR MÁS,
                <br />
                <em>{data.profile.full_name.split(" ")[0] || "TEAM"}!</em>
              </>
            )}
          </h1>
          <p>
            {staff
              ? "Menos tareas pendientes. Más acompañamiento real."
              : "Disciplina hoy, resultados mañana."}
          </p>
          <Link
            className="hero-link"
            href={`${base}/${staff ? "asesorados" : "entrenamiento"}`}
          >
            {staff ? "Gestionar mi equipo" : "Ver mi entrenamiento"}
            <ArrowUpRight size={18} />
          </Link>
        </div>
        <div className="hero-quote">
          <span>
            “No se trata de ser perfecto,
            <br />
            sino de ser constante.”
          </span>
          <strong>Jhon Mejía</strong>
        </div>
        <span className="hero-label">
          {String(data.settings.tagline || "Hagamos que las cosas pasen.")}
        </span>
      </section>
      <div className="metrics-grid">
        {staff ? (
          <>
            <Metric
              icon={UsersRound}
              label="Asesorados activos"
              value={active.length}
              detail={`${data.clients.length} en tu equipo`}
            />
            <Metric
              icon={CalendarCheck}
              label="Revisiones pendientes"
              value={pending.length}
              detail="Acompaña su próximo paso"
            />
            <Metric
              icon={MessageSquare}
              label="Mensajes sin leer"
              value={unread.length}
              detail="Una respuesta hace la diferencia"
            />
            <Metric
              icon={Wallet}
              label="Cobros vencidos"
              value={overdue.length}
              detail={
                overdue.length
                  ? "Revisa los pagos pendientes"
                  : "Tu cartera está al día"
              }
              accent
            />
          </>
        ) : (
          <>
            <Metric
              icon={Scale}
              label="Peso actual"
              value={measure?.weight ? `${measure.weight} kg` : "—"}
              detail={
                measure
                  ? `Registro del ${formatDate(String(measure.day))}`
                  : "Registra tu primer avance"
              }
            />
            <Metric
              icon={Dumbbell}
              label="Masa muscular"
              value={measure?.muscle ? `${measure.muscle} kg` : "—"}
              detail="Registro manual de tu medición"
            />
            <Metric
              icon={Flame}
              label="Grasa corporal"
              value={measure?.body_fat ? `${measure.body_fat} %` : "—"}
              detail="Tu evolución, a tu ritmo"
            />
            <Metric
              icon={Target}
              label="Cumplimiento semanal"
              value={
                progress?.percentage !== null
                  ? `${progress?.percentage} %`
                  : "—"
              }
              detail={`${progress?.complete || 0} de ${progress?.assigned || 0} entrenamientos hasta hoy`}
              accent
            />
          </>
        )}
      </div>
      {staff ? (
        <>
          <div className="dashboard-grid">
            <section className="card attention-card">
              <CardTitle
                title="Tu equipo necesita de ti"
                href={`${base}/seguimiento`}
                label="Ver seguimiento"
              />
              <div className="attention-intro">
                <span className="pulse-icon">
                  <Target size={21} />
                </span>
                <div>
                  <strong>Los pequeños ajustes hacen grandes cambios.</strong>
                  <p>Prioriza a quienes tienen algo pendiente hoy.</p>
                </div>
              </div>
              <div className="attention-list">
                {pending.slice(0, 4).map((row) => (
                  <Link
                    key={row.id}
                    href={`${base}/seguimiento?cliente=${row.client_id}`}
                  >
                    <span className="avatar">
                      {data.clients
                        .find((c) => c.id === row.client_id)
                        ?.full_name.slice(0, 2)
                        .toUpperCase()}
                    </span>
                    <span>
                      <strong>
                        {
                          data.clients.find((c) => c.id === row.client_id)
                            ?.full_name
                        }
                      </strong>
                      <small>Revisión semanal por responder</small>
                    </span>
                    <span className="badge badge-yellow">Seguimiento</span>
                    <ChevronRight size={17} />
                  </Link>
                ))}
                {active
                  .filter(
                    (c) => !currentPlan(data.plans, c.id, "training", today),
                  )
                  .slice(0, 3)
                  .map((c) => (
                    <Link key={c.id} href={`${base}/asesorados/${c.id}`}>
                      <span className="avatar">
                        {c.full_name.slice(0, 2).toUpperCase()}
                      </span>
                      <span>
                        <strong>{c.full_name}</strong>
                        <small>No tiene entrenamiento vigente</small>
                      </span>
                      <span className="badge">Plan pendiente</span>
                      <ChevronRight size={17} />
                    </Link>
                  ))}
                {!pending.length &&
                  !active.some(
                    (c) => !currentPlan(data.plans, c.id, "training", today),
                  ) && (
                    <Empty
                      title="Todo listo para seguir creciendo"
                      description="Las revisiones y los planes pendientes aparecerán aquí."
                    />
                  )}
              </div>
            </section>
            <section className="card">
              <CardTitle title="Accesos que te ahorran tiempo" />
              <div className="quick-actions">
                <Modal
                  title="Invitar asesorado"
                  trigger={
                    <span>
                      <span className="quick-icon">
                        <UsersRound />
                      </span>
                      <strong>Añadir asesorado</strong>
                      <small>Da la bienvenida al team</small>
                      <ArrowUpRight />
                    </span>
                  }
                >
                  <InviteForm
                    profiles={data.profiles}
                    superadmin={data.profile.role === "superadmin"}
                  />
                </Modal>
                {[
                  [
                    "entrenamiento",
                    "Diseñar entrenamiento",
                    "Rutinas que se adaptan a ellos",
                    Dumbbell,
                  ],
                  [
                    "alimentacion",
                    "Diseñar alimentación",
                    "Un plan para cada objetivo",
                    Utensils,
                  ],
                  [
                    "mensajes",
                    "Abrir conversaciones",
                    "Acompaña cada paso",
                    MessageSquare,
                  ],
                ].map(([slug, title, description, Icon]) => {
                  const I = Icon as typeof Dumbbell;
                  return (
                    <Link key={String(slug)} href={`${base}/${slug}`}>
                      <span className="quick-icon">
                        <I />
                      </span>
                      <strong>{String(title)}</strong>
                      <small>{String(description)}</small>
                      <ArrowUpRight />
                    </Link>
                  );
                })}
              </div>
            </section>
          </div>
          <section className="card">
            <CardTitle
              title="Asesorados recientes"
              href={`${base}/asesorados`}
              label="Ver todos"
            />
            {data.clients.length ? (
              <div className="mini-client-grid">
                {[...data.clients]
                  .sort((a, b) => b.created_at.localeCompare(a.created_at))
                  .slice(0, 4)
                  .map((c) => (
                    <Link key={c.id} href={`${base}/asesorados/${c.id}`}>
                      <span className="avatar avatar-lg">
                        {c.full_name.slice(0, 2).toUpperCase()}
                      </span>
                      <strong>{c.full_name}</strong>
                      <small>
                        {c.details.goal || "Objetivo por completar"}
                      </small>
                      <span
                        className={`badge ${c.status === "active" ? "badge-green" : ""}`}
                      >
                        {c.status === "active"
                          ? "Activo"
                          : c.status === "invited"
                            ? "Invitado"
                            : "Pausado"}
                      </span>
                    </Link>
                  ))}
              </div>
            ) : (
              <Empty
                title="Tu próximo gran resultado empieza con una persona"
                description="Invita a tu primer asesorado y construye su plan personalizado."
              />
            )}
          </section>
        </>
      ) : (
        <>
          <div className="dashboard-grid">
            <section className="card today-training">
              <CardTitle
                title="Tu entrenamiento de hoy"
                href={`${base}/entrenamiento`}
                label="Ver semana"
              />
              {routine?.items.length ? (
                <>
                  <div className="training-cover">
                    <span className="badge badge-yellow">
                      DÍA {weekday(today)}
                    </span>
                    <Dumbbell size={90} />
                    <div>
                      <small>FUERZA · CONSTANCIA · PROGRESO</small>
                      <h3>{routine.title}</h3>
                      <p>{training?.title}</p>
                    </div>
                  </div>
                  <div className="routine-meta">
                    <span>
                      <Dumbbell size={15} />
                      {routine.items.length}{" "}
                      {routine.items.length === 1 ? "ejercicio" : "ejercicios"}
                    </span>
                    <span>
                      <Clock size={15} />A tu ritmo
                    </span>
                    <span>
                      <TrendingUp size={15} />
                      Plan personalizado
                    </span>
                  </div>
                  <Link
                    className="btn btn-primary full"
                    href={`${base}/entrenamiento`}
                  >
                    <Play size={16} />
                    Iniciar entrenamiento
                  </Link>
                </>
              ) : (
                <Empty
                  title={
                    training ? "Hoy toca recuperar" : "Tu plan está en camino"
                  }
                  description={
                    training
                      ? "El descanso también es parte del progreso. Consulta tu semana y vuelve con energía."
                      : "Jhon te asignará una rutina adaptada a tu objetivo."
                  }
                />
              )}
            </section>
            <section className="card">
              <CardTitle
                title="Tu alimentación de hoy"
                href={`${base}/alimentacion`}
                label="Ver menú"
              />
              {menu?.items.length ? (
                <>
                  <div className="nutrition-summary">
                    <span className="nutrition-art">
                      <Utensils size={38} />
                    </span>
                    <div>
                      <small>ENERGÍA PARA TU OBJETIVO</small>
                      <strong>
                        {menu.items.reduce((total, i) => total + i.calories, 0)}{" "}
                        <span>kcal</span>
                      </strong>
                      <p>{menu.items.length} comidas planificadas</p>
                    </div>
                  </div>
                  <div className="meal-preview">
                    {menu.items.slice(0, 4).map((item, i) => (
                      <div key={item.id}>
                        <span className="meal-number">0{i + 1}</span>
                        <span>
                          <strong>{item.title}</strong>
                          <small>{item.quantity || item.notes}</small>
                        </span>
                        <b>{item.calories} kcal</b>
                      </div>
                    ))}
                  </div>
                  <Link
                    className="btn btn-outline full"
                    href={`${base}/alimentacion`}
                  >
                    Ver plan completo
                    <ArrowRight size={16} />
                  </Link>
                </>
              ) : (
                <Empty
                  title="Alimenta tu propósito"
                  description="Aquí encontrarás las comidas y cantidades de tu plan personalizado."
                />
              )}
            </section>
          </div>
          <div className="dashboard-grid">
            <section className="card">
              <CardTitle
                title="Tu progreso, paso a paso"
                href={`${base}/progreso`}
              />
              <div className="tabs">
                <span className="active">Peso</span>
                <span>Tu evolución real</span>
              </div>
              <ProgressChart records={data.measurements} />
            </section>
            <section className="card">
              <CardTitle
                title="Un equipo siempre contigo"
                href={`${base}/chat`}
                label="Abrir chat"
              />
              <div className="coach-callout">
                <span className="avatar avatar-lg">JM</span>
                <div>
                  <h3>Jhon Mejía</h3>
                  <p>Tu entrenador. Tu equipo.</p>
                  <span className="badge badge-green">
                    Acompañamiento personalizado
                  </span>
                </div>
              </div>
              <blockquote>
                “Cada repetición cuenta. Cada decisión suma. Confía en el
                proceso y vamos por más.”
              </blockquote>
              <Link className="btn btn-primary full" href={`${base}/chat`}>
                <Sparkles size={17} />
                Pregúntale al asistente IA
              </Link>
              <Link className="btn btn-quiet full" href={`${base}/mensajes`}>
                <MessageSquare size={17} />
                Escribir a Jhon
              </Link>
            </section>
          </div>
          <div className="bottom-callouts">
            <Link href={`${base}/fotos`}>
              <Camera />
              <div>
                <strong>Tu cambio, en imágenes</strong>
                <small>Compara tus fotos y reconoce tu avance.</small>
              </div>
              <ArrowRight />
            </Link>
            <Link href={`${base}/referidos`}>
              <Gift />
              <div>
                <strong>Entrena, comparte y gana</strong>
                <small>Invita a alguien a formar parte del team.</small>
              </div>
              <ArrowRight />
            </Link>
          </div>
        </>
      )}
      <div className="motivation-strip">
        <CheckCircle2 size={18} />
        <span>
          Un plan para ti. Acompañamiento real.{" "}
          <strong>Resultados que construyes cada día.</strong>
        </span>
        <span>
          TEAM JHON MEJÍA <ArrowUpRight size={16} />
        </span>
      </div>
    </>
  );
}
