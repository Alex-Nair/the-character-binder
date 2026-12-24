import { FormattedContent } from "@/components/formatted-content";
import { Card } from "@/components/ui/card";

export const metadata = { title: "Q&A | The Character Binder" };

// Copy an entry to add a card. In quoted strings, use \n for a line break
// and \n\n or \\p for a paragraph. Put each code fence on its own line.
const questions: { header: string; content: string }[] = [
  {
    header: "Where do I start?",
    content:
      "Open [Characters](/characters) and choose **New Character**.\nSelect *No Blueprint* to start with a blank sheet.",
  },
  {
    header: "Can I reuse a sheet layout?",
    content:
      "Yes. Open the character’s settings and choose **Convert to Blueprint**.\\pYou can find the new template in [Blueprints](/blueprints). Changes to the template leave the original character untouched.",
  },
  {
    header: "What does BinderScript look like?",
    content:
      "This example calculates a bonus and prints it in the script messages.\n```\nvar strengthScore = 14\nvar bonus = floor((strengthScore - 10) / 2)\nlog(bonus)\n```",
  },
];

export default function QnaPage() {
  return (
    <div className="space-y-6 px-5 pt-16 pb-12 sm:px-10 lg:px-16">
      <h1 className="mb-9 text-3xl font-bold tracking-tight">Q&amp;A</h1>
      {questions.map(({ header, content }) => (
        <Card key={header} className="gap-4 bg-[#10233d]/65 p-6 sm:p-8">
          <h2 className="text-center text-xl font-semibold wrap-anywhere">{header}</h2>
          <FormattedContent text={content} />
        </Card>
      ))}
    </div>
  );
}
