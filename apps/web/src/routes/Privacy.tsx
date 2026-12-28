import { Link } from 'react-router-dom';
import { Github } from '@/components/ui/brand-icons';
import { useMarketingBeacon } from '@/lib/analytics';
import { usePageTitle } from '@/hooks/use-page-title';


export default function PrivacyPage() {
  useMarketingBeacon();
  usePageTitle("Privacy Policy — MarkView");
  return (
    <div className="landing">
      {/* Sticky Nav Bar */}
      <nav className="landing-navbar">
        <div className="landing-navbar-inner">
          <Link to="/" className="landing-navbar-brand" style={{ textDecoration: 'none' }}>
            <img src="/icon-192.png" alt="MarkView" className="landing-navbar-logo" />
            <span className="landing-navbar-name">MarkView</span>
          </Link>
          <div className="landing-navbar-links">
            <Link to="/docs" className="landing-navbar-github" style={{ textDecoration: 'none' }}>Docs</Link>
            <Link to="/" className="landing-navbar-github" style={{ textDecoration: 'none' }}>Open editor</Link>
            <a href="https://github.com/abgnydn/markview" target="_blank" rel="noopener noreferrer" className="landing-navbar-github">
              <Github size={16} />
              <span>GitHub</span>
            </a>
          </div>
        </div>
      </nav>

      {/* Spacer for fixed navbar */}
      <div style={{ height: 64 }} />

      <div style={{ padding: '40px 20px 80px', maxWidth: '800px', margin: '0 auto', width: '100%' }}>
        <h1 className="landing-section-title" style={{ fontSize: '2.5rem', marginBottom: '12px' }}>Privacy Policy</h1>
        <p style={{ color: '#71717a', fontSize: '14px', marginBottom: '48px' }}>Last updated: December 28, 2026</p>

        <div className="landing-legal-content">
          <h2>1. Our Commitment to Privacy</h2>
          <p>MarkView is built on a privacy-first, local-first architecture. By default, your documents, files, and workspace data stay on your device. MarkView does not require an account and does not collect your document content for advertising. Network requests happen for site analytics on the published website (see Website Analytics) and when you explicitly use a feature that needs them, such as GitHub import, live collaboration, public share links, or optional local-AI model downloads (described below).</p>

          <h2>2. Data Processing</h2>
          <p>Markdown rendering, file parsing, syntax highlighting, diagram generation, and document editing happen locally in your browser or desktop app. MarkView uses IndexedDB for workspace persistence on web — this data stays on your device by default. Content leaves your device only when you explicitly use a sharing/collaboration/import feature described in this policy.</p>

          <h2>3. What We Do NOT Collect</h2>
          <p>When you use MarkView locally (without optional network features), MarkView does not collect:</p>
          <ul style={{ color: '#a1a1aa', lineHeight: '2', paddingLeft: '20px' }}>
            <li>Your document contents for analytics or advertising</li>
            <li>Your file names or directory structures</li>
            <li>Your editing history or version snapshots</li>
            <li>Your annotations or highlights</li>
            <li>Your workspace configurations</li>
            <li>Personal information or identifiers inside the editor</li>
          </ul>
          <p>If you explicitly use GitHub import, live collaboration, or a public share link, only the data needed for that feature is transmitted as described below.</p>

          <h2>4. Website Analytics</h2>
          <p>The published markview.ai website uses Cloudflare Web Analytics, a cookie-free, aggregate page-metrics service. This may load a Cloudflare beacon script on website pages, including the web editor route. It is used for aggregate site metrics and is not used to read or collect your document content.</p>
          <p><strong>Desktop app:</strong> The MarkView desktop app does not include this website analytics beacon.</p>

          <h2>5. Peer-to-Peer Collaboration</h2>
          <p>MarkView&apos;s real-time collaboration feature uses WebRTC (via Yjs) for direct peer-to-peer connections. Document data is transmitted directly between collaborating browsers. Connection signaling uses temporary WebSocket connections so peers can discover each other; signaling is used for session setup and is not intended to store document content.</p>

          <h2>6. Public Share Links</h2>
          <p>When you explicitly create a public share link, the content you choose to share is uploaded to MarkView&apos;s Cloudflare Worker/R2 storage so the link can be viewed by recipients. Do not use public share links for content you do not want uploaded. You can revoke/delete a share link from within the app when that option is available.</p>

          <h2>7. GitHub Import</h2>
          <p>When you use the GitHub Import feature, MarkView fetches public repository data directly from GitHub&apos;s API and raw content URLs. These requests go directly from your browser to GitHub — MarkView does not proxy, cache, or log these requests.</p>

          <h2>8. Third-Party Services</h2>
          <ul style={{ color: '#a1a1aa', lineHeight: '2', paddingLeft: '20px' }}>
            <li><strong>GitHub API</strong> — Used only when you explicitly import from a GitHub repository</li>
            <li><strong>Cloudflare (collaboration/share infrastructure)</strong> — Used only when you explicitly use live collaboration or public share links</li>
            <li><strong>Hugging Face</strong> — Only after you opt into local AI (workspace chat or semantic search) are on-device models downloaded once from Hugging Face&apos;s CDN and cached: the ~23 MB embedding model, the ~220 MB chat model, and — when you use the painting-atmosphere depth effect on a capable device — the ~50 MB depth model. The models then run entirely in your browser — your documents and questions are not uploaded by MarkView.</li>
          </ul>

          <h2>9. Desktop Application</h2>
          <p>The MarkView desktop application (macOS, Windows, Linux) operates entirely offline for local editing. It does not phone home, check for updates automatically, or transmit your document data. Network requests occur only for features you explicitly use (for example GitHub import, collaboration, or share links).</p>

          <h2>10. Children&apos;s Privacy</h2>
          <p>MarkView does not knowingly collect personal information from children under 13. MarkView is designed to work locally without accounts.</p>

          <h2>11. Changes to This Policy</h2>
          <p>We may update this Privacy Policy from time to time. Changes will be posted on this page with an updated revision date.</p>

          <h2>12. Contact</h2>
          <p>For privacy-related questions, please contact us at <a href="mailto:privacy@markview.ai" style={{ color: '#a5b4fc' }}>privacy@markview.ai</a>.</p>
        </div>
      </div>

      {/* Footer */}
      <footer className="landing-footer">
        <img src="/icon-192.png" alt="MarkView Logo" style={{ width: 44, height: 44, borderRadius: 10, margin: '0 auto 20px auto', display: 'block', opacity: 0.9 }} />
        <p><strong>MarkView</strong> — Open source markdown documentation viewer</p>
        <p className="landing-footer-sub">Built with Vite · React · WebRTC (Yjs) · Shiki · Mermaid · KaTeX</p>
        <p className="landing-footer-links">
          <Link to="/docs">Docs</Link>
          <span>·</span>
          <a href="https://www.npmjs.com/package/@markview/core" target="_blank" rel="noopener noreferrer">npm</a>
          <span>·</span>
          <a href="https://github.com/abgnydn/markview" target="_blank" rel="noopener noreferrer">GitHub</a>
          <span>·</span>
          <Link to="/terms">Terms</Link>
          <span>·</span>
          <Link to="/privacy">Privacy</Link>
        </p>
      </footer>
    </div>
  );
}
