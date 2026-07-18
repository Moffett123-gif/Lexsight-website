import { Link } from "wouter";

const LAST_UPDATED = "July 17, 2026";

export default function Privacy() {
  return (
    <div className="max-w-3xl mx-auto px-6 py-10 sm:py-14" data-testid="page-privacy">
      <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground mb-3">
        Legal
      </p>
      <h1 className="text-3xl font-bold tracking-tight text-foreground mb-2">Privacy Policy</h1>
      <p className="text-sm text-muted-foreground mb-10">Last updated: {LAST_UPDATED}</p>

      <div className="space-y-8 text-sm leading-relaxed text-foreground/90">
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">1. Who we are</h2>
          <p>
            This Privacy Policy describes how <strong>LexSight AI</strong> (“LexSight,” “we,” “us,”
            or “our”) collects, uses, and shares information when you use:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-muted-foreground">
            <li>our website at{" "}
              <a href="https://www.lexsight.net" className="text-primary hover:underline">
                www.lexsight.net
              </a>
            </li>
            <li>
              the <strong>LexSight AI</strong> mobile application distributed through the{" "}
              <strong>Apple App Store</strong> for iOS
            </li>
            <li>
              the <strong>LexSight AI</strong> mobile application distributed through{" "}
              <strong>Google Play</strong> for Android
            </li>
          </ul>
          <p className="text-muted-foreground">
            This policy applies equally to the iOS App Store version, the Google Play version, and
            the website, unless a section notes otherwise.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">2. Information we collect</h2>
          <p>Depending on how you use LexSight, we may collect:</p>
          <ul className="list-disc pl-5 space-y-1.5 text-muted-foreground">
            <li>
              <strong className="text-foreground">Account information:</strong> email address and a
              hashed password when you create an account
            </li>
            <li>
              <strong className="text-foreground">User content:</strong> contracts and documents you
              upload (PDFs, Word files, or images), plus generated analyses, summaries, red flags,
              Q&amp;A messages, and related metadata
            </li>
            <li>
              <strong className="text-foreground">Purchase / entitlement data:</strong> whether you
              unlocked premium features. Payments are processed by{" "}
              <strong>Apple</strong> (App Store / In-App Purchase),{" "}
              <strong>Google</strong> (Google Play Billing), or{" "}
              <strong>Stripe</strong> (website). We do not receive or store your full payment card
              numbers
            </li>
            <li>
              <strong className="text-foreground">Technical data:</strong> basic device and app
              diagnostics needed to operate the service (for example platform type and error logs)
            </li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">3. How we use information</h2>
          <ul className="list-disc pl-5 space-y-1.5 text-muted-foreground">
            <li>Provide account login and sync your contracts across devices</li>
            <li>Analyze uploaded contracts and generate summaries, risk findings, and Q&amp;A answers</li>
            <li>Process and verify premium unlocks and restore purchases</li>
            <li>Operate, secure, and improve LexSight</li>
            <li>Respond to support and account-deletion requests</li>
          </ul>
          <p className="text-muted-foreground">
            LexSight is for informational purposes only and is not legal advice.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            4. App Store and Google Play purchases
          </h2>
          <p className="text-muted-foreground">
            If you purchase premium features in the iOS app, the transaction is handled by Apple
            under Apple’s terms and privacy practices. If you purchase in the Android app, the
            transaction is handled by Google under Google’s terms and privacy practices. We may
            receive confirmation that a purchase or restore was successful (for example through
            RevenueCat) so we can unlock features in the app. We do not control Apple’s or Google’s
            billing systems.
          </p>
          <p className="text-muted-foreground">
            For questions about charges, refunds, or payment methods on iOS, contact Apple Support
            or manage subscriptions/purchases in your Apple ID settings. For Android, use Google
            Play support or your Google account purchase history.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">5. Third-party services</h2>
          <p className="text-muted-foreground">
            We use trusted service providers to run LexSight, which may process data on our behalf,
            including:
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-muted-foreground">
            <li>Cloud hosting and database providers</li>
            <li>AI processing providers used to analyze contract text</li>
            <li>RevenueCat (purchase entitlement verification for mobile)</li>
            <li>Stripe (website payments)</li>
            <li>Apple App Store / Google Play (mobile payments)</li>
          </ul>
          <p className="text-muted-foreground">
            These providers process data only as needed to provide their services and under their
            own privacy policies where applicable.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">6. Data sharing</h2>
          <p className="text-muted-foreground">
            We do not sell your personal information. We share data only with service providers
            that help us operate LexSight, when required by law, or to protect the rights, safety,
            and security of LexSight and our users.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">7. Data retention and security</h2>
          <p className="text-muted-foreground">
            We retain account and contract data while your account is active and as needed to
            provide the service. Data in transit is protected with encryption (HTTPS/TLS). No
            method of transmission or storage is 100% secure; we use reasonable measures to protect
            your information.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">8. Account deletion</h2>
          <p className="text-muted-foreground">
            You can permanently delete your LexSight AI account and associated data at any time
            using our public deletion page:
          </p>
          <p>
            <Link href="/delete-account" className="text-primary font-medium hover:underline">
              https://www.lexsight.net/delete-account
            </Link>
          </p>
          <p className="text-muted-foreground">
            Deletion removes your account login, uploaded contracts, analyses, favorites, and
            related data associated with that account. This applies whether you signed up through
            the iOS app, the Android app, or the website.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">
            9. Children’s privacy
          </h2>
          <p className="text-muted-foreground">
            LexSight is not directed to children under 13 (or the minimum age required in your
            jurisdiction). We do not knowingly collect personal information from children.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">10. Your choices (including iOS)</h2>
          <ul className="list-disc pl-5 space-y-1.5 text-muted-foreground">
            <li>You may update or delete your account as described above</li>
            <li>
              On iOS, you can manage App Store purchases and privacy settings in{" "}
              <strong>Settings → [Your Name] → Media &amp; Purchases</strong> and Apple’s privacy
              controls
            </li>
            <li>
              On Android, you can manage Google Play purchases and privacy settings in your Google
              account and device settings
            </li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">11. Changes to this policy</h2>
          <p className="text-muted-foreground">
            We may update this Privacy Policy from time to time. The “Last updated” date at the top
            of this page will change when we do. Continued use of LexSight after an update means
            you accept the revised policy.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-foreground">12. Contact</h2>
          <p className="text-muted-foreground">
            For privacy questions about LexSight AI on the website, iOS App Store, or Google Play,
            contact us through{" "}
            <a href="https://www.lexsight.net" className="text-primary hover:underline">
              www.lexsight.net
            </a>
            .
          </p>
        </section>
      </div>
    </div>
  );
}
