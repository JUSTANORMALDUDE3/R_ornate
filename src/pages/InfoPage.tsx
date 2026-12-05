import { BookOpen, HelpCircle, Info } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';

export function InfoPage() {
  const { section } = useParams<{ section: string }>();

  const current = section === 'guidelines' ? 'guidelines' : section === 'help' ? 'help' : 'about';

  return (
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2 rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-2">
          <Link
            to="/info/about"
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium transition ${
              current === 'about'
                ? 'bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                : 'text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]'
            }`}
          >
            <Info className="h-4 w-4" />
            About R/ornate
          </Link>
          <Link
            to="/info/guidelines"
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium transition ${
              current === 'guidelines'
                ? 'bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                : 'text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]'
            }`}
          >
            <BookOpen className="h-4 w-4" />
            Community Guidelines
          </Link>
          <Link
            to="/info/help"
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium transition ${
              current === 'help'
                ? 'bg-[var(--th-selected-bg)] text-[var(--th-selected-text)]'
                : 'text-[var(--th-text-secondary)] hover:text-[var(--th-text-primary)]'
            }`}
          >
            <HelpCircle className="h-4 w-4" />
            Help
          </Link>
        </div>

        <article className="rounded-2xl border border-[var(--th-border)] bg-[var(--th-surface)] p-6 space-y-4">
          {current === 'about' && (
            <>
              <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--th-text-primary)]">
                About R/ornate
              </h1>
              <p className="text-sm leading-relaxed text-[var(--th-text-secondary)]">
                R/ornate is a private, neighbor-first digital discussion forum built for apartment
                residents, nearby friends, and our interconnected local social network.
              </p>
              <div className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-4 space-y-2">
                <h2 className="text-sm font-semibold text-[var(--th-text-primary)]">One Central Forum</h2>
                <p className="text-sm leading-relaxed text-[var(--th-text-secondary)]">
                  Instead of fragmenting conversations across separate groups or sub-forums, every
                  discussion in R/ornate lives in a single unified community feed. Categories act
                  strictly as helpful filters so everyone stays connected.
                </p>
              </div>
              <p className="text-sm leading-relaxed text-[var(--th-text-secondary)]">
                Use R/ornate to ask quick building questions, recommend reliable tradespeople or
                local restaurants, organize weekend gatherings, swap items in Marketplace, or track
                Lost &amp; Found updates.
              </p>
            </>
          )}

          {current === 'guidelines' && (
            <>
              <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--th-text-primary)]">
                Community Guidelines
              </h1>
              <ul className="space-y-3 text-sm leading-relaxed text-[var(--th-text-secondary)]">
                <li className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-4">
                  <strong className="block text-[var(--th-text-primary)]">1. Be Kind &amp; Neighborly</strong>
                  You share real-world spaces with the people here. Keep disagreements respectful,
                  constructive, and welcoming.
                </li>
                <li className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-4">
                  <strong className="block text-[var(--th-text-primary)]">2. Protect Privacy</strong>
                  Never post private phone numbers, door codes, personal financial details, or
                  sensitive resident information without explicit consent.
                </li>
                <li className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-4">
                  <strong className="block text-[var(--th-text-primary)]">3. Pick the Right Category</strong>
                  Choose the closest matching category and clear title so neighbors can search and
                  filter topics effortlessly.
                </li>
                <li className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-4">
                  <strong className="block text-[var(--th-text-primary)]">4. Report Issues Responsibly</strong>
                  If a post or comment violates guidelines, use the Report button so the
                  administrator can review it promptly.
                </li>
              </ul>
            </>
          )}

          {current === 'help' && (
            <>
              <h1 className="font-[var(--font-display)] text-2xl font-bold text-[var(--th-text-primary)]">
                Using R/ornate
              </h1>
              <div className="space-y-3 text-sm leading-relaxed text-[var(--th-text-secondary)]">
                <div className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-4">
                  <h2 className="font-semibold text-[var(--th-text-primary)]">Creating &amp; Saving Drafts</h2>
                  <p className="mt-1">
                    Click <strong>Create Post</strong> in the top bar anytime. You can publish
                    immediately or click <strong>Save Draft</strong> to finish later from{' '}
                    <Link to="/my-posts?tab=drafts" className="font-semibold text-[var(--th-accent)] hover:underline">
                      My Posts &amp; Drafts
                    </Link>
                    .
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-4">
                  <h2 className="font-semibold text-[var(--th-text-primary)]">Filtering &amp; Search</h2>
                  <p className="mt-1">
                    Use the top search bar to find titles, post text, tags, categories, or authors.
                    Select any category in the left sidebar or feed bar to filter the central feed.
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--th-border)] bg-[var(--th-surface-soft)] p-4">
                  <h2 className="font-semibold text-[var(--th-text-primary)]">Demo Content Notice</h2>
                  <p className="mt-1">
                    Posts marked with a <span className="rounded border border-[var(--th-border)] px-1.5 py-0.5 text-xs text-[var(--th-text-primary)]">Demo</span> badge are sample discussions created for local prototyping and can be removed by the administrator anytime.
                  </p>
                </div>
              </div>
            </>
          )}
        </article>
      </div>
  );
}
