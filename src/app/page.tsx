export default function HomePage() {
  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: "2rem" }}>
      <h1>IOL Hackaton T+3</h1>
      <p>Frontend y backend Next.js listos para desplegar en Vercel.</p>
      <ul>
        <li>
          <code>GET /api/health</code>
        </li>
        <li>
          <code>GET /api/instruments</code>
        </li>
      </ul>
    </main>
  );
}
