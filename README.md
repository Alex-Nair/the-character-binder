<div align="center">
    <h1 style="mb:">The Character Binder</h1>
    <img src="public/icon.png" height="350">
    <h3>One website, every TTRPG.</h3>
</div>

<hr>

### What is this?
**The Character Binder** is a Next JS website where you can create character sheets for almost any TTRPG that you could think of. That's the key note - ANY. TTRPGs everyone knows, obscure TTRPGs, something you made up on the fly just yesterday, all of them can be remade in The Character Binder to easily keep track of characters for your system.

It works through relying on *modularity* rather than pre-built systems. Character sheets are built brick-by-brick, letting you decide where everything goes. Do you need an inventory? Go ahead and add one. Do you need a stamina bar? Put one in wherever you want. How about an entire category just for spells? Just add it in, and you're good to go. Customizability is the crux of The Character Binder, and why anything is possible with it.

To help add towards the customzability of each individual sheets, *BinderScript* was made to allow you to automate various parts of your sheet. You can do basic things, like setting the maximums of statistics or the values of attributes on your character's sheet. However, you can go even further through conditionals, loops, functions, referencing the sheet, and so on. What you can do with BinderScript is extensive, and possibly limitless. If you want something to be automated, generally you can make it automated.

This version of the program is the *server*-based version, meaning that it's only meant for developers and is built to be hosted on a server. If you want to personally use this on your computer (e.g. offline and without having to worry about space restrictions or email verification), have a look at [the local version](https://github.com/Alex-Nair/the-character-binder-local) of this project.

### What can it do?
- Create character sheets, each of which can be designed differently and have whatever information you need for that character.
- Create parties to group characters together, giving each one a name and image to better separate your characters from one-another.
- Create blueprints for various systems, letting you more easily create a character for a given system by auto-populating the character sheet with the blueprint.
- Use BinderScript to automate simple and complex calculations on your character sheet. This includes the maximum values of statistics and variables, the actual value of variables, what gets displayed in the description of features, and so on.
- Share your characters and blueprints between other users, letting multiple people work on and use a sheet at any given time, including letting others see your sheet.
- Effectively make any character or NPC that you could ever need for any TTRPG that you could think of, without having to compromise on any pre-built systems or work around mechanics meant for other TTRPGs.

### How to setup The Character Binder.
Again, this is the SERVER version of the project. If you want the version that is easier to use locally, AND is far easier to setup, check out [this project](https://github.com/Alex-Nair/the-character-binder-local) instead.

Installing The Character Binder and getting it running locally can take some time, especially if you're not ued to using NextJS applications. Here is a step-by-step guide on how to do it from scratch, targeted at both people who have no exposure to Node, and to those who have plenty.

- **Step 1:** Install the Node Package Manager (npm), which can be found [here](https://nodejs.org/en/download).
<br>

- **Step 2:** Clone the repository (or download it as a ZIP)
<br>


- **Step 3:** Go into the root directory and run ```npm install```. Then, set up the .env file like so:

```
DATABASE_URL=[URL TO POSTGRESQL DATABASE GOES HERE]
BETTER_AUTH_SECRET=[BETTER AUTH SECRET GOES HERE]
BETTER_AUTH_URL=[WEBSITE URL GOES HERE]
RESEND_API=[API KEY FOR RESEND GOES HERE]
RESEND_FROM=[EMAIL USED FOR RESEND GOES HERE]
```
- Once you've done this, run ```npx drizzle-kit push```.
<br>

- **Step 4:** Launch the website and make sure everything is working through ```npm run dev```, or by building it (```npm run build``` followed by ```npm run start```).

### Contributions and derivative work.
If you want to contribute to the codebase, by all means, go ahead! If you have a feature that you think everyone could benefit from, or found a bug and managed to fix it, feel free to create a pull request for your code. Do your best to structure it well and clearly state what you added or how you fixed whatever problem it was that you encountered.

As for what is allowed as a contribution, generally anything works. The only thing that would get rejected is any TTRPG-specific feature. For example,  while I may in the future create a starting blueprint from D&D and Call of Cthulhu, I won't be accepting pull requests that simply add a new blueprint into every new profile. Generally if it's specifically for a single TTRPG, it may not be the best thing to add to the main project.

That being said, if you want to create your own forks of the project, by all means, go ahead. Derivative work falls under the [MIT License](LICENSE.md), which effectively means that you can do whatever with the project. I would prefer credit if you use this in any form of non-commercial or commercial application, however.