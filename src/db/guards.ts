import type { Client } from "@libsql/client";

// SQLite CHECK constraints cannot query other tables. Install persistent
// triggers on first connection after push, including after table rebuilds.
export async function installGuards(client: Client) {
  const triggers: string[] = [];
  function guard(table: string, event: string, condition: string, message: string) {
    const operation = event.split(" ")[0];
    triggers.push(`
      CREATE TRIGGER IF NOT EXISTS guard_${table}_${operation}
      AFTER ${event} ON ${table}
      WHEN ${condition}
      BEGIN SELECT RAISE(ABORT, '${message}'); END;
    `);
  }

  function checkIdentifiers(table: string, event: string, sheet: string, filter = "") {
    guard(table, event, `EXISTS (
      SELECT identifier FROM (
        SELECT section_id, identifier FROM statistics ${filter}
        UNION ALL
        SELECT section_id, identifier FROM variables ${filter}
      ) AS attributes
      JOIN sections s ON s.id = attributes.section_id
      JOIN categories c ON c.id = s.category_id
      WHERE c.sheet_id = ${sheet}
      GROUP BY identifier HAVING count(*) > 1
    )`, "Duplicate sheet identifier");
  }

  for (const table of ["statistics", "variables"]) {
    for (const event of ["INSERT", "UPDATE OF identifier, section_id"]) {
      checkIdentifiers(table, event,
        "(SELECT sheet_id FROM sections JOIN categories ON categories.id = sections.category_id WHERE sections.id = NEW.section_id)",
        "WHERE identifier = NEW.identifier");
    }
  }
  checkIdentifiers("sections", "UPDATE OF category_id",
    "(SELECT sheet_id FROM categories WHERE id = NEW.category_id)");
  checkIdentifiers("categories", "UPDATE OF sheet_id", "NEW.sheet_id");

  for (const event of ["INSERT", "UPDATE"]) {
    guard("character_party_links", event, `NOT EXISTS (
      SELECT 1 FROM sheets s JOIN parties p ON p.id = NEW.party_id
      WHERE s.id = NEW.character_id AND s.is_blueprint = 0 AND
        (s.owner_id = p.owner_id OR EXISTS (
          SELECT 1 FROM sheet_access WHERE sheet_id = s.id AND user_id = p.owner_id
        ))
    )`, "Party owner must have access to the character");
  }
  guard("sheets", "UPDATE OF is_blueprint",
    "NEW.is_blueprint = 1 AND EXISTS (SELECT 1 FROM character_party_links WHERE character_id = NEW.id)",
    "Remove character from parties before converting to blueprint");

  triggers.push(`
    CREATE TRIGGER IF NOT EXISTS revoke_party_links AFTER DELETE ON sheet_access
    BEGIN
      DELETE FROM character_party_links
      WHERE character_id = OLD.sheet_id
        AND party_id IN (SELECT id FROM parties WHERE owner_id = OLD.user_id)
        AND NOT EXISTS (SELECT 1 FROM sheets WHERE id = OLD.sheet_id AND owner_id = OLD.user_id);
    END;
  `);
  await client.batch(triggers, "write");
}
