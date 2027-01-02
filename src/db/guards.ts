import type { Pool } from "pg";

// Drizzle push manages tables. Install procedural constraints once per version,
// including when several Next workers open a freshly pushed database together.
export async function install(client: Pool, version: string, ddl: string) {
  const check = "select 1 from binder_infrastructure where version=$1";
  if ((await client.query(check, [version])).rowCount) return;
  const connection = await client.connect();
  try {
    await connection.query("begin");
    await connection.query("select pg_advisory_xact_lock(742013,1)");
    if (!(await connection.query(check, [version])).rowCount) {
      await connection.query(ddl);
      await connection.query("insert into binder_infrastructure values ($1)", [version]);
    }
    await connection.query("commit");
  } catch (error) {
    await connection.query("rollback");
    throw error;
  } finally {
    connection.release();
  }
}

export const guardVersion = "guards-1";
export function installGuards(client: Pool) {
  return install(client, guardVersion, `
    create or replace function binder_identifier() returns trigger language plpgsql as $$
    begin
      if tg_op <> 'INSERT' then
        delete from sheet_identifiers where kind=tg_table_name and ref=old.id;
      end if;
      if tg_op <> 'DELETE' then
        insert into sheet_identifiers(sheet_id,identifier,kind,ref)
        select c.sheet_id,new.identifier,tg_table_name,new.id
        from sections s join categories c on c.id=s.category_id where s.id=new.section_id;
      end if;
      return null;
    end $$;
    create or replace trigger attribute_guard after insert or delete or update of identifier,section_id
      on statistics for each row execute function binder_identifier();
    create or replace trigger attribute_guard after insert or delete or update of identifier,section_id
      on variables for each row execute function binder_identifier();

    create or replace function binder_move() returns trigger language plpgsql as $$
    begin
      if tg_table_name='categories' then
        update sections set category_id=category_id where category_id=new.id;
      else
        update statistics set section_id=section_id where section_id=new.id;
        update variables set section_id=section_id where section_id=new.id;
        update features set section_id=section_id where section_id=new.id;
        update events set section_id=section_id where section_id=new.id;
      end if;
      return null;
    end $$;
    create or replace trigger move_category after update of sheet_id on categories
      for each row execute function binder_move();
    create or replace trigger move_section after update of category_id on sections
      for each row execute function binder_move();

    create or replace function binder_membership() returns trigger language plpgsql as $$
    declare principal integer; maker integer;
    begin
      select owner_id into maker from sheets where id=new.character_id and not is_blueprint for share;
      select owner_id into principal from parties where id=new.party_id for share;
      if maker is null or principal is null or
        (maker<>principal and not exists (select 1 from sheet_access
          where sheet_id=new.character_id and user_id=principal for share)) then
        raise exception 'Party owner must have access to the character' using errcode='23514';
      end if;
      return new;
    end $$;
    create or replace trigger party_guard before insert or update on character_party_links
      for each row execute function binder_membership();

    create or replace function binder_revoke() returns trigger language plpgsql as $$
    begin
      delete from character_party_links l using parties p
      where p.id=l.party_id and p.owner_id=old.user_id and l.character_id=old.sheet_id
      and not exists(select 1 from sheets where id=old.sheet_id and owner_id=old.user_id);
      return null;
    end $$;
    create or replace trigger revoke_party_links after delete or update of sheet_id,user_id on sheet_access
      for each row execute function binder_revoke();
    create or replace function binder_parent() returns trigger language plpgsql as $$
    begin
      if new.owner_id<>old.owner_id then
        if tg_table_name='sheets' then
          update categories set sheet_id=sheet_id where sheet_id=new.id;
          update sheet_access set write_access=write_access where sheet_id=new.id;
          delete from character_party_links l using parties p where l.party_id=p.id and l.character_id=new.id
            and p.owner_id<>new.owner_id and not exists(select 1 from sheet_access a where a.user_id=p.owner_id and a.sheet_id=new.id);
        else
          update character_party_links set party_id=party_id where party_id=new.id;
        end if;
      end if;
      if tg_table_name='sheets' then
        if new.is_blueprint and exists(select 1 from character_party_links where character_id=new.id)
          then raise exception 'Remove character from parties before converting to blueprint'; end if;
      end if;
      return new;
    end $$;
    create or replace trigger guard_sheet after update of is_blueprint,owner_id on sheets
      for each row execute function binder_parent();
    create or replace trigger guard_party after update of owner_id on parties
      for each row execute function binder_parent();
  `);
}
