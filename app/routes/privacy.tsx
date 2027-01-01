import { MarketingLayout } from "~/components/marketing-layout";

export function meta() {
  return [
    { title: "Privacy Policy - ExtractVibe" },
    {
      name: "description",
      content: "How ExtractVibe collects, uses, and protects your data.",
    },
  ];
}

export default function PrivacyPage() {
  return (
    <MarketingLayout>
      <section className="px-6 py-24 md:py-32">
        <div className="mx-auto w-full max-w-3xl">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-[hsl(var(--muted-foreground))]">
            Legal
          </p>
          <h1 className="mt-4 font-display text-4xl font-bold tracking-tight sm:text-5xl">
            Privacy Policy
          </h1>
          <p className="mt-3 text-sm text-[hsl(var(--muted-foreground))]">
            Last updated: January 1, 2027
          </p>

          <div className="mt-12 space-y-10 text-sm leading-relaxed text-[hsl(var(--muted-foreground))] sm:text-base">
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-[hsl(var(--foreground))]">
                1. Information we collect
              </h2>
              <p>
                When you create an account or use ExtractVibe, we store your account email,
                API keys, submitted website URLs, extracted brand kit outputs, and usage
                counters needed to run extraction jobs and enforce quotas.
              </p>
              <p>
                To find abuse, FingerprintIQ recognizes your browser from its properties and keeps
                an ID in it for up to 400 days, except in the EU, the UK and other places where you
                must agree first.
              </p>
              <p>
                We also count visits to this site and our docs: the page, the website or campaign
                you came from, your country, whether you use a phone or a computer, how long you
                stay, whether you use the page, and a few actions, such as copying a brand kit. Some
                actions include the website you enter or what you search for in the brand directory.
                The counter is part of FingerprintIQ. It saves no IP address and sets no cookie and
                no ID. It only notes in your browser, until you close the tab, that your visit was
                counted. It counts nothing when your browser sends Do Not Track or Global Privacy
                Control.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-[hsl(var(--foreground))]">
                2. How we use data
              </h2>
              <p>
                We use this data to render and analyze public websites you submit, serve your
                brand kits through the dashboard and API, prevent abuse, and respond to
                support requests. We do not sell your personal information.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-[hsl(var(--foreground))]">
                3. Third-party processors
              </h2>
              <ul className="list-disc space-y-1.5 pl-6">
                <li>
                  <strong className="text-[hsl(var(--foreground))]">Cloudflare</strong> for
                  Workers compute, D1 database, R2 storage, Browser Rendering, and Workers AI.
                </li>
                <li>
                  <strong className="text-[hsl(var(--foreground))]">OpenRouter</strong> for
                  optional AI brand voice and synthesis inference.
                </li>
                <li>
                  <strong className="text-[hsl(var(--foreground))]">FingerprintIQ</strong> for
                  device intelligence and automated-abuse protection on sign-up and API routes, and
                  for counting visits.
                </li>
                <li>
                  <strong className="text-[hsl(var(--foreground))]">RogerIQ</strong> for
                  customer support messages and signed support chat sessions.
                </li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-[hsl(var(--foreground))]">
                4. Data retention and deletion
              </h2>
              <p>
                Account data and extraction history remain available while your account is
                active. You may request export or deletion of your account data at any time
                through our support channel or by emailing{" "}
                <a
                  href="mailto:support@extractvibe.com"
                  className="text-[hsl(var(--foreground))] underline underline-offset-4"
                >
                  support@extractvibe.com
                </a>
                .
              </p>
            </section>
          </div>
        </div>
      </section>
    </MarketingLayout>
  );
}
