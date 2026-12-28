// Synthetic D&D 2024 level-20 Barbarian. Original notes, not copied rules.
// Three levels of detail share the same class, gear and derived attributes.
export function barbarian(detail = 1) {
  const names = ["Abilities","Skills","Combat","Features","Inventory","Story"];
  const cats = names.map((name,i) => ({ id:i+1, name, sortOrder:i, icon:"" }));
  const groups = ["Scores","Saves","Checks","Proficiencies","Resources","Attacks",
    "Class","Subclass","Feats","Equipment","Supplies","History","Allies"].map((name,i) => ({
    id:i+1, name, categoryId:[1,1,2,2,3,3,4,4,4,5,5,6,6][i], icon:"", colour:"White", sortOrder:i,
  }));
  const row = (name,i,sectionId) => ({id:i+1, name, sectionId, icon:"", colour:"White", sortOrder:i});
  const attr = (name,i,s) => ({ ...row(name,i,s), type:"STANDARD", hasMaximum:false, bar:false, identifier:name.toLowerCase().replaceAll(" ","_") });
  const abilities = ["Strength","Dexterity","Constitution","Intelligence","Wisdom","Charisma"];
  const stats = [...abilities,"Health","Rages","Hit Dice","Gold","Silver","Rations","Temp HP","Inspiration","Exhaustion","Death Saves"]
    .map((n,i)=>({...attr(n,i,i<6?1:5),value:[24,14,24,8,12,10,285,6,20,120,50,7][i]??0,hasMaximum:i===6||i===7,bar:i===6}));
  const vars = [...abilities.map(a=>a+" Save"),"Athletics","Acrobatics","Stealth","Sleight of Hand","Arcana",
    "History","Investigation","Nature","Religion","Animal Handling","Insight","Medicine","Perception","Survival",
    "Deception","Intimidation","Performance","Persuasion","Armor Class","Speed","Initiative","Proficiency","Damage Bonus","Attack Bonus"]
    .map((n,i)=>({...attr(n,i,i<6?2:i<24?3:5),hidden:false}));
  const entries = [
    "Rage","Unarmored Defense","Weapon Mastery","Danger Sense","Reckless Attack","Primal Knowledge",
    "Extra Attack","Fast Movement","Feral Instinct","Instinctive Pounce","Brutal Strike","Relentless Rage",
    "Improved Brutal Strike","Persistent Rage","Indomitable Might","Primal Champion",
    "Frenzy","Mindless Rage","Retaliation","Intimidating Presence",
    "Great Weapon Master","Tough","Alert","Ability Increase","Boon of Combat Prowess",
    "Greataxe","Javelins","Handaxe","Longbow","Dagger","Rope","Backpack","Bedroll","Torches",
    "Flint","Map","Waterskin","Tools","Healing potions","Travel clothes","Languages","Training",
    "Background","Campaign notes","Allies","Personal goals",
  ];
  const script = (n,i,s) => ({...row(n,i,s),subtitle:"",description:"",functionCode:"",hidden:false,hideDescription:false});
  const feats = entries.map((n,i)=>({
    ...script(n,i,i<16?7:i<20?8:i<25?9:i<30?6:i<40?10:i<42?4:i<44?12:13),
    activationState:"ALWAYS ENABLED",executionOrder:i,
    subtitle:i<25?"Level 20 · "+n:"Field notes",
    description:("Remember "+n+" when planning the next encounter. "+
      (i<25?"Check available actions and remaining resources before committing to the attack. ":"Review with the party after resting. "))
      .repeat((i<25?[1,2,4]:i<42?[0,1,2]:[1,5,14])[detail]).trim(),
    functionCode:i===0?"health.max=285;rages.max=6;proficiency=6;damage_bonus=4":
      i===1?"armor_class=10+floor((dexterity-10)/2)+floor((constitution-10)/2)":
      i===7?"speed=40":i===8?"initiative=floor((dexterity-10)/2)":"",
  }));
  feats[2].functionCode = vars.slice(0,24).map((v,i)=>v.identifier+"=floor(("+abilities[[0,1,2,3,4,5,0,1,1,1,3,3,3,3,3,4,4,4,4,4,5,5,5,5][i]].toLowerCase()+"-10)/2)").join("\n");
  const actions = ["Take damage","Heal","Begin rage","Use hit die","Long rest","Attack","Throw","Restock"]
    .map((n,i)=>({...script(n,i,5),functionCode:["param amount: number\nhealth-=amount","param amount: number\nhealth+=amount","rages-=1","hit_dice-=1;health+=roll(1d12+7)","health=health.max;rages=6","log(roll(1d20+13))","log(roll(1d6+7))","rations+=1"][i]}));
  return {cats,groups,stats,vars,feats,actions};
}

export const fields = { ownerId:1,name:"Kara of the North",image:"https://example.org/kara.webp",system:"D&D 2024",isBlueprint:false };
