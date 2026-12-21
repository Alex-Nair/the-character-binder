import { Dices, NotebookPen, WandSparkles } from "lucide-react";
import { Card } from "@/components/ui/card";

const questions = [
  {
    title: "What is this website?",
    icon: NotebookPen,
    color: "text-primary",
    answer: "The Character Binder lets you design your own character sheet. Choose which stats to track, organize your inventory, and share the sheet with your party.",
  },
  {
    title: "Can this work for any TTRPG?",
    icon: Dices,
    color: "text-violet-300",
    answer: "Yes. Set up fields and formulas for your game, from a D&D ability modifier to a Call of Cthulhu sanity score. Homebrew rules work too.",
  },
  {
    title: "How do I get started?",
    icon: WandSparkles,
    color: "text-teal-300",
    answer: "Sign up and open Characters to create your first sheet. Start with a name and a few stats, then save your layout as a blueprint to use again.",
  },
];

function Die() {
  return (
    <svg aria-hidden="true" viewBox="-200 -90 400 180" className="mx-auto w-full max-w-md text-primary">
      <g fill="none" stroke="currentColor" strokeWidth=".7">
        <circle r="75" opacity=".35" />
        <circle r="83" opacity=".45" strokeDasharray="1 6.45" />
        <path d="M-190 0H-98 M98 0H190" opacity=".45" />
      </g>
      <g stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className="drop-shadow-[0_0_10px_#22d3ee66]">
        <path fill="#123758" d="M0-61 54-31V31L0 61-54 31V-31Z" />
        <path fill="#195578" d="M0-61 36-20 54 31 0 43-54 31-36-20Z" />
        <path fill="#0a203e" d="M-36-20H36L0 43Z" />
        <path d="M-54-31-36-20M54-31 36-20M0 43V61" />
      </g>
      <text textAnchor="middle" y="10" fill="currentColor" fontSize="25" fontWeight="700">20</text>
    </svg>
  );
}

export default function Home() {
  return (
    <div className="flex flex-1 flex-col justify-center bg-[radial-gradient(ellipse_at_50%_28%,#112944,transparent_56%)] px-5 py-16 sm:px-10 xl:px-16">
      <header className="text-center">
        <Die />
        <h1 className="mt-6 text-[clamp(2rem,4.4vw,4.75rem)] leading-tight font-bold tracking-tight">
          THE CHARACTER <span className="text-primary">BINDER</span>
        </h1>
        <p className="mt-3 text-xl tracking-wide text-muted-foreground sm:text-2xl">One site, every TTRPG.</p>
      </header>
      <section aria-label="About The Character Binder" className="mx-auto mt-14 grid w-full max-w-6xl gap-5 lg:grid-cols-3 xl:mt-20">
        {questions.map(({ title, icon: Icon, color, answer }) => (
          <Card key={title} className="gap-3 p-6 xl:p-8">
            <div className={color}>
              <div className="mb-3 grid size-12 place-items-center rounded-xl bg-current/10">
                <Icon size={26} strokeWidth={1.7} />
              </div>
            </div>
            <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
            <p className="text-base leading-relaxed text-muted-foreground">{answer}</p>
          </Card>
        ))}
      </section>
    </div>
  );
}
