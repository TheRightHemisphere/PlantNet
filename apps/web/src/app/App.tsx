export default function App() {
  return (
    <div className="page-shell">
      <header className="site-header">
        <p className="wordmark">Fieldnote</p>
      </header>

      <main aria-labelledby="page-title">
        <p className="eyebrow">Plant field notes</p>
        <h1 className="page-title" id="page-title">
          Notice what grows around you.
        </h1>
        <p className="intro">
          Use this space to explore plant observations. Identification results
          are not available until a provider or approved on-device model is
          configured.
        </p>

        <section className="status-panel" aria-labelledby="status-title">
          <h2 id="status-title">Identification is not configured yet</h2>
          <p role="status" aria-live="polite">
            This starter does not identify plants or upload photos. No
            identification service is connected.
          </p>
        </section>
      </main>
    </div>
  );
}
