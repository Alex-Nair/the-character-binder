type Article = { header: string; content: string };
type Topic = Article & { link: string; cards: Article[] };

// Each topic creates an index card and a page at /help/{link}.
// Use a unique URL segment for link. The cards use the same formatting as Q&A.
export const topics: Topic[] = [
  {
    link: "characters",
    header: "Getting started with characters",
    content: "Create your first character and organise its sheet.",
    cards: [
      {
        header: "Create a character",
        content: "Open [Characters](/characters) and choose **New Character**.\n\nLeave *No Blueprint* selected to start with a blank sheet, or choose a template to fill it in.",
      },
      {
        header: "Build a section",
        content: "Use **+** to create a category such as *Inventory*. Select it and add a section called *Equipped*.\nYou can now add features to represent your equipment.",
      },
    ],
  },
  {
    link: "binderscript",
    header: "How to use BinderScript",
    content: "Calculate values in features and show the results in descriptions.",
    cards: [
      {
        header: "Calculate a bonus",
        content: "Add this code to an enabled feature. The result is available to other features and to display text.\n```\nvar score = 14\nglobal var bonus = floor((score - 10) / 2)\n```",
      },
      {
        header: "Display the result",
        content: "Enter **Bonus {global.bonus}** in the feature’s subtitle. With the score above, the sheet displays **Bonus 2**.",
      },
    ],
  },
];
