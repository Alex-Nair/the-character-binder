import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { FormattedContent } from "@/components/formatted-content";
import { topics } from "./topics";

export const metadata = { title: "Help | The Character Binder" };

export default function HelpPage() {
  return (
    <div className="space-y-6 px-5 pt-16 pb-12 sm:px-10 lg:px-16">
      <h1 className="mb-9 text-3xl font-bold tracking-tight">Help</h1>
      {topics.map(({ header, content, link }) => (
        <Card key={link} className="relative gap-4 bg-[#10233d]/65 p-6 transition-colors hover:ring-primary/60 focus-within:ring-primary sm:p-8">
          <h2 className="px-6 text-center text-xl font-semibold wrap-anywhere">
            <Link href={`/help/${link}`} className="after:absolute after:inset-0">
              {header}
              <ChevronRight aria-hidden className="absolute top-1/2 right-5 -translate-y-1/2 text-primary" />
            </Link>
          </h2>
          <div className="px-6 text-center [&_a]:relative [&_a]:z-10 [&_pre]:text-left">
            <FormattedContent text={content} />
          </div>
        </Card>
      ))}
    </div>
  );
}
