type Article = { header: string; content: string };
type Topic = Article & { link: string; cards: Article[] };

export const topics: Topic[] = [
  {
    link: "start",
    header: "How to get started.",
    content: "What are characters? What are parties? What are blueprints? If this is your first time using this website, then this help page is for you.",
    cards: [
      {
        header: "Getting strated.",
        content: "First, you'll have to either [create an account](/signup) or [login](/login). Once you have your account, you're ready to begin.",
      },
      {
        header: "Characters, parties, and blueprints.",
        content: "Characters, parties, and blueprints make up the three different things that you can build in The Character Binder. Each one serves its own purpose, and can be accessed on the sidebar.\\p**Characters** are your bread and butter. When you make a new character for a campaign, a new NPC, or whatever it may be, so long as it needs statistics, features, and a sheet all for itself, a character sheet is the way to go. Simply head over to [characters](/characters) on the sidebar, click \"New Character\", and get to work. As for how to actually flesh out your new character, if you need more guidance, you can find plenty [here](/help/characters).\\p**Parties:** Once you have a bunch of characters (including both ones you've made and ones people have shared with you), naturally, you'll want to group them together so that you know who belongs where. The [parties](/parties) tab is a perfect place to do this. Simply head over there, click \"Add Party\", give it a name and image (if you want), and start acdding characters to it. Parties aren't something you can share with others. They exist entirely to make it easier for you to group characters together in a way that makes it convenient for you.\\p**Blueprints:** If you're making a bunch of characters for the same system, you'll likely run into a slight problem - you have to remake a lot of stuff that doesn't change from character-to-character. For example, a system like D&D has attribute scores, skills, armour class, proficiency bonuses, hit dice, and plenty more that doesn't change all that much. Fortunately, there's a way to get around the tedious stuff without needing to constantly clone characters. Simply head to the [blueprints](/blueprints) tab, click \"New Blueprint\", give it a name and image (optional), and start making. Blueprints are like character sheets, but aren't usable. Instead, they provide a template sheet. That way, when you next make a character, you can select to use a blueprint that you have access to. If you do, the character sheet starts off filled in with all of the information from the blueprint, rather than being a blank slate."
      },
      {
        header: "Sharing characters and blueprints.",
        content: "As hinted at earlier, you can give other users access to your characters or blueprints, allowing them to use your blueprints and view your character sheets, without being able to edit them unless you permit it. This lets you do things like share your character sheet with the rest of your party or your game master. Alternatively, you can also share blueprints you made, such as for a TTRPG system you personally made.\\pTo actually share a character or blueprint, you *MUST* be the owner of said character or blueprint. If you are, head to the gear icon in the top-right in that sheet, and click on \"Manage Access\". From there, you can type in someone's username, decide if they have write access (if they do, they'll be able to freely edit the sheet), and add them to the list of people who have access.\\pHaving access to someone else's character or blueprint causes it to be displayed under your own characters or blueprints, as to keep them separate. You can add other people's characters to parties that you made even if you don't have write access to them, and you can use other people's blueprints even if you don't have write access to it. You can also clone sheets regardless of if you have write access or not to them, letting you create derivatives without altering the original copy."
      },
    ],
  },
  {
    link: "characters",
    header: "How to make character sheets.",
    content: "Confused on how to fill in your character sheet, including what categories, sections, and all of those other things mean? This help page will get you up to speed with the ways you can build your character sheet and blueprints.",
    cards: [
      {
        header: "The design of sheets.",
        content: "If you created a character with no blueprint right now, you'll find that waiting for you there is... Nothing. Well, there's metadata, but that's about it. No statistics, inventory, magic, or anything. That is where you come in.\\pSheets (both characters and blueprints) are very customizable, and what you show where is up to you. You can choose what categories exist, what sections are in each one, and what gets displayed where.",
      },
      {
        header: "The structure of a sheet.",
        content: "If you create a character and try to add something to them (that plus button in the bottom-right corner), you can add one of six things to your character.\\p**Categories:** Categories are shown in the same list as where Metadata goes, and is useful to fully section various parts of your character. You can have one category for statistics, another for abilities, another for inventory, and so on.\\p**Sections:** Once you've made your first category, you can start to create sections within it. This gives you another way to separate parts of your character, and mainly exists to help you in both scripting (see [the BinderScript tutorial for more information](/help/binderscript)) and ordering elements.\\p**Elements:** Once you have a section in a category, you can start adding elements to it. Statistics, variables, features, and events are all elements, each of which does something different. Statistics can be used for things that the player keeps track of, such as HP and stamina. Variables can be used for static values that the player doesn't normally change, such as strength or level. Features can be used to describe abilities or automate systems using BinderScript. Finally, events lets you automate or activate things at a single click, letting you perform calculations or checks through a simple script.\\pWhen it comes to structuring your character sheet, everything is generally ordered in alphabetical order. Categories are alphabetically ordered (except for \"Metadata\", which alawys sits at the end). Sections within each category are sorted alphabetically. And every element is sorted alphabetically, but each is given their own chunk within a section - first statistics, then variables, then features, and finally events. However, you have control over the order of everything. If you make something in a character sheet, you'll notice that you can set its \"order\". Items in a sheet will be ordered from lowest order to highest, with alphabetical ordering used if they have the same order. This way, if you have a category named \"statistics\" and another named \"magic\", for example, you can set \"magic\" to have a higher order than \"statistics\" if you want it to appear after statistics."
      },
      {
        header: "Creating statistics and variables.",
        content: "The main two things that you'll be working with, especially at the start, are *attributes*, or statistics and variables. Both are very similar - they have a name, order, can have a maximum, have various forms of representation, and so on. The main difference, however, is how they're set.\\pStatistics are controlled manually while you're playing, and are things that you'll adjust often. Health, stamina, magic, and so on. All of those are good things to make statistics.\\pVariables, meanwhile, are far more static. You're not expected to constantly alter them, and so they remain at a set variable for you to read and use whenever you need it. Things like attribute scores (strength, dexterity, etc.), level, and so on. These are decided by functions, not you mid-game.\\pStatistics and variables aren't just used to show you information - they can be used in scripts as well. You'll notice that they all have an \"identifier\" field. This is effectively what you'll use to reference and set values in BinderScript functions, as well as how you'll manipulate statistics in events. Identifiers are automatically set, however they must be unique throughout your entire sheet (the website will let you know if an identifier isn't unique, and if you need to change it)."
      },
      {
        header: "Making features and functions.",
        content: "Beyond basic statistics and variables, you'll want to use features to represent different pieces of information. Items in an inventory, a lsit of abilities, a set of perks or techniques that a character knows. Treat features both as a way to represent information on your character sheet, as well as a way to script information and automate otherwise tedious shuffling.\\pWhen you create a feature, you'll notice that alongside the things that you are probably used to by now, there is also a section for BinderScript, as well as \"execution order\". The section for BinderScript is the function of the feature, and is basically what the feature does. You can use this to automate parts of a passive feature, or set up your character (such as setting their initial attributes or maximums). Again, you'll want to learn how [BinderScript](/help/binderscript) works before you try to do anything complicated.\\pThe execution order gives you more control over which feature gets run first. Whenever you update your character sheet, everything on your sheet is reset, and then it is all very quickly updated by running through the functions in your features from lowest execution order to highest, alphabetically sorting whenevr needed. So, if you want feature A to have its function run before feature B's function, ensure that feature A has a lower execution order than feature B."
      },
      {
        header: "Using events.",
        content: "While not useful in every sheet, events let you, at a press of a button, reference information from your character sheet and run a script using it in order to update statistics and give you results. This can be useful if you want to automate specific parts of your sheet, such as performing a skill check, taking damage while accounting for resistances, and so on.\\pJust like feature functions, events are fully scripted in BinderScript. There are a few differnces however, once again listed in the [BinderScript tutorial](/help/binderscript). A major difference that you'll notice almost immediately is that events can use parameters, which means that when you click \"execute\" to run an event, you have to provide some information to the event that will (usually) alter what it does. What's the incoming damage, what element is it, what's the required DC for the skill roll, and so on. What parameters an event takes is also decided by how it's programmed."
      },
      {
        header: "From characters to blueprints.",
        content: "Blueprints exist as a way to automatically populate a new character sheet with categories, sections, and elements before you even lift a finger. All you have to do is simply create a blueprint, fill it in with all of your information once, and then the next time you make a character, you can use that blueprint that you made.\\pThe way blueprints are structured is very similar to how character sheets are structured. However, if you make a blueprint, you'll notice that they are far more minimal. You aren't meant to actually use a blueprint as your character sheet, after all. It simply exists as a way to quickly make a character sheet without needing to go through all of the grunt-work more than once.\\pIf you did accidently go through that grunt-work before realising the power of blueprints, then not to worry. You can simply click on the gear icon in the top-right corner of the character sheet, and convert the character to a blueprint. This will take all of the information in the character sheet and, as the name suggests, create a blueprint based entirely off of the character without deleting or altering the original character in any way."
      },
      {
        header: "Shfiting content around.",
        content: "A tiny bit of advice that might help you in things like inventory management - You can drag and drop elements (statistics, variables, features, and events) around to move them between sections without the need of the [migration](/help/sharing) tool. Naturally, you need to at least have write access or be the owner of the sheet to do this. But if you are, simply click and hold on the name of an element, and then drag it onto another section to move it.\\pDo note that you can't drag and drop between categories in character sheets, so if you want to move something from one category to another, you'll have to rely on migrating it. However, in blueprints, you can freely move sections and elements around to your heart's content via dragging and dropping."
      }
     ],
  },
  {
    link: "binderscript",
    header: "How to use BinderScript.",
    content: "Never programmed in your life, or perhaps you're just confused on what BinderScript even has to offer? This help page will give you a rundown on how programming works, how to set up simple scripts, how different functiosn and events work together, and an entire documentation on every in-built function BinderScript has to offer.",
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
  {
    link: "sharing",
    header: "Sharing and migrating.",
    content: "Got a game master or party you'd like to share your character with? Or maybe an item or event you'd like to copy to another character? This help page will teach you how to work between characters and with others.",
    cards: [
      {
        header: "Sharing characters and blueprints.",
        content: "Sharing your characters lets others see or edit them, while sharing your blueprints also lets others use them. You can only share characters and blueprints that you own, meaning that even if you can edit someone else's character, only they can decide who can see and edit it.\\To share a character or blueprint, simply go to the gear icon in the top-right, click it, and click \"Manage Access\". From there, type in someone's username, decide if they have write access or not, and add them to the list of users with access. Simple.\\pWrite access simply means that the user is capable of completely editing the character, including metadata. If someone doesn't have write access, they can only see the sheet, not edit it (though again in teh case of blueprints, they can still use your blueprints when making characters). And again, even if someone has write access, they CANNOT delete your sheet, or edit access to it. That includes removing your ability to access your own sheet - *the owner of a character or blueprint will always have ultimate access to them.*"
      },
      {
        header: "Migrating content.",
        content: "Whenever you edit an element, section, or category, you may notice that you can \"migrate\" it to another character. Doing so allows you to send the item to another character sheet, either copying it over, or transferring it.\\pWhen you migrate something, you can select to migrate either to the current character you're migrating from (for example, if you want to move a feature between categories) or another character you have access to (either own or have at bare minimum the ability to write to). From there, you can either clone or move the item to the target. Moving deletes it from the original character, while cloning maintains the copy on the original character.\\pNote that when migrating, the target character MUST have a valid target for whatever it is you are migrating. If you want to migrate a section, the target character must have a category. If it's an element, the target character must have a section. And so on."
      },
    ],
  },
];
