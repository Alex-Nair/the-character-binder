import { FormattedContent } from "@/components/formatted-content";
import { Card } from "@/components/ui/card";

export const metadata = { title: "Q&A | The Character Binder" };

const questions: { header: string; content: string }[] = [
  {
    header: "What is this?",
    content:
      "**The Character Binder** is a place where you can create and keep track of characters for almost any TTRPG you'll be a part of. Instead of having a pre-made sheet for you to use, you can customise and build the sheet however you see fit.\\pDo you want to add a sanity bar alongside a hunger bar? Go ahead. Do you need a whole new category to keep track of cybernetic augmentations? If you say so. Is there a lot of math that you have to do for one action, and you just want a quick button you can press on the sheet to do it all for you? Sure, why not? With The Character Binder, you can practically create a character for almost any TTRPG you could think of. And even better, with scripting, you can automate everything to spend less time shuffling paper, and more time playing the game.",
  },
  {
    header: "How do I get started?",
    content:
      "Create an account with a verified email, and then make your first character. After that, get experimenting! You'll want to look at the [help](/help) page to get a better idea of what you can do with your character sheets, along with what blueprints are once you've grown tired of making repetitive details by hand for each individual character. You can build your character however you wish, and share it with whoever you like, making the whole process of managing a party much simpler for all members involved.",
  },
  {
    header: "How do I write functions or events? What even is BinderScript?",
    content:
      "*BinderScript* is a scripting language made specifically for The Character Binder. It emulates many other standard programming languages, such as Python, C++, and Javascript, and lets you automate various features throughout your character sheet through functions in features, as well as through events. The general structure of the code is similar to many other high-level programming languages, especially Javascript. However, for a full breakdown of BinderScript's capabilities, as well as how and where to use it, check out [the help page specifically dedicated to BinderScript](/help/binderscript).",
  },
  {
    header: "Is this free?",
    content: "For now, yes! The Character Binder is completely free, and I plan on keeping it free so long as I can maintain it. How long that will be depends on a lot of factors, however for now, rest assured that I don't have any plans on making this paid for or adding a higher tier plan/subscription any time soon. That, and evne if this program (for some reason) became paid, the open source code will remain open source, meaning you can always download it and use it for your own purposes, free of charge (though this website requiring money to use will probably never happen)."
  },
  {
    header: "Can I support you in other ways?",
    content:
      "If you want, the best way to support me is to simply spread the word. Though, don't feel obliged to. The fact that you're using something that I made is already more than enough to make me feel happy, after all.",
  },
  {
    header: "Can I make my own version of The Character Binder? Can I host it locally?",
    content:
      "Indeed you can! If you have the technical know-how, then by visiting [the GitHub page for this website](https://github.com/Alex-Nair/the-character-binder), you can download, build, and run the website locally on your machine. Doing so will mean all of the data will be kept locally on your device rather than saved globally to your server, meaning any characters you create on the local website will remain private. However, unless you host your version of the website, nobody online will be able to access your character no matter what access permission you give in the website, so keep that in mind!",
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
