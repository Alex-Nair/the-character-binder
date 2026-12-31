export async function seed(client) {
  await client.query(`
    insert into users(id, username, email)
      select i,'player'||i,'player'||i||'@example.org' from generate_series(1,8) i
      on conflict(id) do nothing;
    select setval('users_id_seq',8);
    insert into sheets(owner_id,name,system,is_blueprint) values
      (1,'Test',null,true),(1,'Character','Game',false);
    insert into sheet_access(sheet_id,user_id,write_access) values(1,2,false),(1,3,true);
    insert into categories(sheet_id,name,sort_order) values(1,'Main',0),(1,'Extra',1);
    insert into sections(category_id,name,colour) values(1,'Base','White'),(2,'Base','Blue');
    insert into statistics(section_id,name,identifier,colour,has_maximum,value) values(1,'Life','hp','White',true,80);
    insert into features(section_id,name,colour,function_code,hidden) values(1,'Core','White','hp=100',true);
  `);
}
