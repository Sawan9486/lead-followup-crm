import { Fragment } from "react";
import Image from "next/image";
import { connection } from "next/server";
import { SiteFooter, SiteHeader } from "@/components/site/frame";
import { QuoteForm, type PickedSample } from "@/components/site/quote-form";
import { CONSULTATION, MINIMUM_JOB, SERVICES } from "@/lib/business";
import { PICKER, sampleById } from "@/lib/demo/samples";
import { stampForm } from "@/lib/leads/form-time";
import kitchen from "../../../public/kitchen.jpg";

const samples: PickedSample[] = PICKER.map(({ id, label, result }) => {
  const { project, budget, timeline, zip, message, contact } = sampleById(id);
  return { id, label, result, values: { project, budget, timeline, zip, message, contact } };
});

const STEPS = [
  [
    "You send the form",
    "It takes two minutes. You get an email with your request number straight away.",
  ],
  [
    "Kari replies",
    "On working days she reads every request by 6 pm, and tells you if we’re the right people.",
  ],
  [
    "We come and measure",
    `The visit takes ${CONSULTATION.length} and costs ${CONSULTATION.price}, credited if you go ahead.`,
  ],
  ["You get it in writing", "One price for the work, and what isn’t in it."],
];

/** Keeps "$6,500–$9,000 each" on one line. */
function Unbroken({ text }: { text: string }) {
  return text.split(/(\$[\d,]+(?:–\$[\d,]+)?(?: each)?)/).map((bit, i) =>
    bit.startsWith("$") ? (
      <span key={i} className="whitespace-nowrap">
        {bit}
      </span>
    ) : (
      bit
    ),
  );
}

/** Breaks only between phrases, at every width. */
const QUOTE = [
  ["“We put the price range", "on the first page."],
  ["Nobody should need", "three site visits"],
  ["to find out a kitchen", "costs more than a car.”"],
];

export default async function Home() {
  // Every visitor gets a form with its own signed start time.
  await connection();
  return (
    <>
      <div className="on-navy bg-ink text-white">
        <SiteHeader />
      </div>
      <main>
        <div className="on-navy bg-ink relative overflow-hidden text-white">
          <div className="mx-auto grid max-w-[1440px] gap-x-10 px-4 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(400px,532px)] lg:grid-rows-[auto_1fr] xl:px-16">
            <div className="pt-6 lg:pt-8">
              <h1 className="text-[clamp(36px,11.9vw,92px)] leading-[0.95] lg:text-[clamp(54px,6vw,92px)]">
                We’ll tell you
                <br />
                what it costs before
                <br />
                we pull up a chair.
              </h1>
              <p className="mt-5 max-w-[560px] text-[19px] leading-normal">
                We work on Denver’s older houses. Kari reads every request by 6&nbsp;pm on working
                days. Most jobs land here:
              </p>
              <dl className="mt-7 grid max-w-[600px] gap-x-8 gap-y-4 sm:grid-cols-3">
                {SERVICES.slice(0, 3).map(({ short, price }) => (
                  <div
                    key={short}
                    className="border-orange flex items-baseline justify-between border-t-4 pt-2 sm:block"
                  >
                    <dt className="text-[17px]">{short}</dt>
                    <dd className="sign text-[27px] whitespace-nowrap">{price}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <section
              id="quote"
              aria-labelledby="quote-title"
              className="text-ink mt-8 scroll-mt-4 rounded-xl bg-white px-4 pt-6 pb-6 sm:px-7 lg:row-span-2 lg:mt-6 lg:mb-12 lg:self-start [&_:focus-visible]:outline-ink"
            >
              <h2 id="quote-title" className="text-[34px]">
                Request a quote
              </h2>
              <QuoteForm started={stampForm()} samples={samples} />
            </section>

            <div className="relative -mx-4 mt-9 h-[260px] overflow-hidden sm:-mx-8 sm:h-[340px] lg:-mr-5 lg:ml-[calc(min(0px,720px-50vw)-2rem)] lg:h-auto lg:min-h-[250px] lg:self-stretch xl:ml-[calc(min(0px,720px-50vw)-4rem)]">
              <Image
                src={kitchen}
                alt="A kitchen with old pine floorboards and a wooden counter"
                fill
                loading="eager"
                sizes="(min-width: 1024px) 58vw, 100vw"
                className="scale-[1.03] object-cover object-[50%_76%]"
              />
            </div>
          </div>
        </div>

        <section id="prices" className="scroll-mt-4 px-4 py-16 sm:px-8 lg:py-24 xl:px-16">
          <div className="mx-auto max-w-[1312px]">
            <h2 className="text-[clamp(38px,5vw,60px)]">What it usually costs</h2>
            <p className="text-soft mt-3 max-w-[60ch] text-[18px]">
              Ranges from our own jobs. Our smallest job is {MINIMUM_JOB}. Below that a good
              handyman serves you better.
            </p>
            <ul className="mt-10">
              {SERVICES.map((service) => (
                <li
                  key={service.name}
                  className="border-ink grid gap-x-8 gap-y-1 border-t-2 py-5 text-[17px] md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] xl:grid-cols-[300px_230px_minmax(0,1.3fr)_minmax(0,1fr)]"
                >
                  <h3 className="text-[27px]">{service.name}</h3>
                  <p>
                    <span className="sign block text-[27px]">{service.price}</span>
                    <span className="text-soft">{service.length}</span>
                  </p>
                  <p className="mt-2 xl:mt-0">
                    <strong className="block">Included</strong>
                    {service.includes}.
                  </p>
                  <p className="mt-2 xl:mt-0">
                    <strong className="block">Comes on top</strong>
                    <Unbroken text={`${service.extra}.`} />
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="how" className="bg-cool scroll-mt-4 px-4 py-16 sm:px-8 lg:py-24 xl:px-16">
          <div className="mx-auto max-w-[1312px]">
            <h2 className="text-[clamp(38px,5vw,60px)]">How a quote works</h2>
            <ol className="mt-10 grid gap-y-0 lg:grid-cols-4">
              {STEPS.map(([title, text], i) => (
                <li
                  key={title}
                  className="relative pb-9 pl-16 text-[17px] last:pb-0 lg:pt-[72px] lg:pr-8 lg:pb-0 lg:pl-0"
                >
                  {i < STEPS.length - 1 && (
                    <span
                      aria-hidden
                      className="bg-ink absolute top-0 bottom-0 left-[20px] w-[3px] lg:top-[20px] lg:right-0 lg:bottom-auto lg:left-0 lg:h-[3px] lg:w-full"
                    />
                  )}
                  <span
                    aria-hidden
                    className="bg-ink sign absolute top-0 left-0 grid size-[43px] place-items-center rounded-full text-[24px] text-white"
                  >
                    {i + 1}
                  </span>
                  <h3 className="pt-1.5 text-[27px] lg:pt-0">{title}</h3>
                  <p className="mt-1.5 max-w-[36ch]">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="px-4 py-16 sm:px-8 lg:py-24 xl:px-16">
          <figure className="mx-auto grid max-w-[1312px] gap-x-16 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)] lg:items-end">
            <blockquote className="sign text-[clamp(34px,3.6vw,54px)] leading-none font-semibold">
              {QUOTE.map((thought) => (
                <span key={thought[0]} className="block">
                  {thought.map((phrase) => (
                    <Fragment key={phrase}>
                      <span className="inline-block">{phrase}</span>{" "}
                    </Fragment>
                  ))}
                </span>
              ))}
            </blockquote>
            <figcaption className="border-orange mt-6 max-w-[62ch] border-t-4 pt-4 text-[18px]">
              <strong>Kari Halvorsen, owner.</strong> She drew construction documents for eight
              years, then bought a 1912 house with a sagging porch. Tomás Ruiz was the carpenter who
              rebuilt it. They started the firm in 2011.
            </figcaption>
          </figure>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
