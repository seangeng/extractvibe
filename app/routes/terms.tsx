import { MarketingLayout } from "~/components/marketing-layout";

export function meta() {
  return [
    { title: "Terms of Service - ExtractVibe" },
    {
      name: "description",
      content: "Terms governing use of the ExtractVibe hosted service and API.",
    },
  ];
}

export default function TermsPage() {
  return (
    <MarketingLayout>
      <section className="px-6 py-24 md:py-32">
        <div className="mx-auto w-full max-w-3xl">
          <p className="text-xs font-medium uppercase tracking-[0.2em] text-[hsl(var(--muted-foreground))]">
            Legal
          </p>
          <h1 className="mt-4 font-display text-4xl font-bold tracking-tight sm:text-5xl">
            Terms of Service
          </h1>
          <p className="mt-3 text-sm text-[hsl(var(--muted-foreground))]">
            Last updated: December 30, 2026
          </p>

          <div className="mt-12 space-y-10 text-sm leading-relaxed text-[hsl(var(--muted-foreground))] sm:text-base">
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-[hsl(var(--foreground))]">
                1. Hosted service and open-source code
              </h2>
              <p>
                The ExtractVibe source code is licensed under the MIT License. These terms
                govern your use of the hosted service, API, and website at extractvibe.com.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-[hsl(var(--foreground))]">
                2. Acceptable use
              </h2>
              <p>
                You may only submit publicly accessible websites and must respect applicable
                laws, rate limits, and third-party intellectual property rights. You may not
                use the service to probe private networks, bypass access controls, or launch
                automated abuse against third-party hosts.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-[hsl(var(--foreground))]">
                3. Brand assets and trademarks
              </h2>
              <p>
                Logos, names, and brand marks extracted from third-party websites remain the
                property of their respective owners. You are responsible for ensuring your use
                of extracted brand kits complies with the owner&apos;s brand guidelines.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-[hsl(var(--foreground))]">
                4. Availability and warranty
              </h2>
              <p>
                The hosted service is provided as is without warranty of uninterrupted
                availability. We may enforce fair-use quotas or suspend abusive API keys to
                protect service stability.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-[hsl(var(--foreground))]">
                5. Contact
              </h2>
              <p>
                Questions about these terms can be sent to{" "}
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
