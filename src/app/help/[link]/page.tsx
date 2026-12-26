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
      {topic.cards.map(({ header, content }) => (
        <Card key={header} className="gap-4 bg-[#10233d]/65 p-6 sm:p-8">
          <h2 className="text-center text-xl font-semibold wrap-anywhere">{header}</h2>
          <FormattedContent text={content} />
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
          Loading blueprint…
        </p>
      }
    >
      <TopicDisplay {...props} />
    </Suspense>
  );
}
