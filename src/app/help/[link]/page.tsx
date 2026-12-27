import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { Card } from "@/components/ui/card";
import { FormattedContent } from "@/components/formatted-content";
import { topics } from "../topics";
import { Suspense } from "react";

export function generateStaticParams() {
  return topics.map(({ link }) => ({ link }));
}

type Props = { params: Promise<{ link: string }> };

async function TopicDisplay({ params }: Props) {
  const { link } = await params;
  const topic = topics.find((entry) => entry.link === link);
  if (!topic) redirect("/help");

  return (
    <div className="space-y-6 px-5 pt-16 pb-12 sm:px-10 lg:px-16">
      <Link href="/help" className="inline-flex items-center gap-1 text-primary hover:underline">
        <ChevronLeft className="size-4" /> All help topics
      </Link>
      <h1 className="mb-9 text-3xl font-bold tracking-tight">{topic.header}</h1>
      {link === "reference" && (
        <nav id="index" aria-label="Reference index" className="flex scroll-mt-6 flex-wrap gap-x-5 gap-y-2">
          {topic.cards.map(({ id, header }) => (
            <a key={id} href={`#${id}`} className="text-sm text-primary hover:underline">
              {header.split(" · ").at(-1)}
            </a>
          ))}
        </nav>
      )}
      {topic.cards.map(({ id, header, content }) => (
        <Card key={header} id={id} className="scroll-mt-6 gap-4 bg-[#10233d]/65 p-6 sm:p-8">
          <h2 className="text-center text-xl font-semibold wrap-anywhere">{header}</h2>
          <FormattedContent text={content} />
          {id && <a href="#index" className="self-end text-sm text-primary hover:underline">Back to index</a>}
        </Card>
      ))}
    </div>
  );
}

export default function TopicPage(props: Props) {
  return (
    <Suspense
      fallback={
        <p role="status" className="m-auto">
          Loading help…
        </p>
      }
    >
      <TopicDisplay {...props} />
    </Suspense>
  );
}
