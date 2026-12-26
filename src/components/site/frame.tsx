import { Phone } from "lucide-react";
import Link from "next/link";
import { Keep } from "@/components/ui/keep";
import { FIRM } from "@/lib/business";

const TEL = "tel:+13035550148";

export function SiteHeader() {
  return (
    <header className="flex min-h-[72px] items-center gap-x-8 px-4 text-[17px] sm:px-8 lg:min-h-[84px] xl:px-16">
      <Link href="/" className="sign text-[23px] no-underline sm:text-[28px]">
        {FIRM.name}
      </Link>
      <nav aria-label="Main" className="hidden gap-8 font-medium lg:flex">
        <Link href="/#prices">Prices</Link>
        <Link href="/#how">How a quote works</Link>
        <Link href="/login">See the owner’s side</Link>
      </nav>
      <a
        href={TEL}
        className="ml-auto flex min-h-11 items-center gap-2.5 text-[19px] font-bold"
        aria-label={`Call ${FIRM.phone}`}
      >
        <Phone aria-hidden className="size-6 sm:size-5" />
        <span className="hidden sm:inline">{FIRM.phone}</span>
      </a>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="on-navy bg-ink px-4 py-12 text-[17px] text-white sm:px-8 xl:px-16">
      <div className="mx-auto flex max-w-[1312px] flex-wrap justify-between gap-x-16 gap-y-8">
        <div>
          <p className="sign text-[28px]">{FIRM.name}</p>
          <p className="mt-2">{FIRM.base}. Visits by appointment.</p>
          <p>
            <Keep>{`${FIRM.license}. Fully insured.`}</Keep>
          </p>
        </div>
        <ul className="grid content-start gap-x-10 sm:grid-cols-2 [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:underline [&_a]:underline-offset-3">
          <li>
            <a href={TEL}>{FIRM.phone}</a>
          </li>
          <li>
            <Link href="/#quote">Request a quote</Link>
          </li>
          <li>
            <Link href="/privacy">Privacy</Link>
          </li>
          <li>
            <Link href="/login">See the owner’s side</Link>
          </li>
        </ul>
        <p className="w-full border-t border-white/30 pt-5">
          This is a demo. The business, its people and its projects are fictional. The kitchen photo
          is by Julia on Unsplash.
        </p>
      </div>
    </footer>
  );
}
