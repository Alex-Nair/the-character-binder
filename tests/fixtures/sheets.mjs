export async function seed(client) {
  await client.executeMultiple(`
PRAGMA foreign_keys=ON;
create table sheets(id integer primary key,owner_id,name,image,system,is_blueprint,created_at,updated_at,revision integer default 0);
create table users(id integer primary key,username);
create table sheet_access(sheet_id,user_id,write_access);
create table categories(id integer primary key,sheet_id,name,icon,sort_order);
create table sections(id integer primary key,category_id,name,icon,sort_order,colour);
create table statistics(id integer primary key,section_id,name,identifier,icon,colour,sort_order,has_maximum,type,bar,value);
create table variables(id integer primary key,section_id,name,identifier,icon,colour,sort_order,has_maximum,type,bar,hidden);
create table features(id integer primary key,section_id,name,icon,colour,sort_order,activation_state,subtitle,description,function_code,execution_order,hidden,hide_description);
create table events(id integer primary key,section_id references sections(id) on delete cascade,name,icon,colour,sort_order,subtitle,description,function_code,hidden,hide_description);
insert into sheets values(1,1,'Test','',NULL,1,0,0,0);
insert into sheet_access values(1,2,0),(1,3,1);
insert into sheets values(2,1,'Character','','Game',0,0,0,0);
insert into categories values(2,1,'Extra','',1);
insert into sections values(2,2,'Base','',0,'Blue');
insert into categories values(1,1,'Main','',0);
insert into sections values(1,1,'Base','',0,'White');
insert into statistics values(1,1,'Life','hp','','White',0,1,'STANDARD',0,80);
insert into features values(1,1,'Core','','White',0,'ALWAYS ENABLED','','','hp=100',0,1,0);`);
}
