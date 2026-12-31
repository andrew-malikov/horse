import { Database } from "bun:sqlite";
import { expect, it } from "vitest";

import { migrate } from "./migrations";

const version = (db: Database) =>
  db.query<{ user_version: number }, []>("pragma user_version").get()!.user_version;

it("rolls back schema changes when an unversioned upgrade fails", () => {
  const db = new Database(":memory:");
  db.exec(`
    create table threads (id text);
    insert into threads values ('original');
    create table spaces (id text);
    create table legacy_spaces (id text);
  `);
  expect(() => migrate(db)).toThrow(/legacy_spaces/);
  expect(version(db)).toBe(0);
  expect(db.query("select id from threads").get()).toEqual({ id: "original" });
  db.exec("drop table legacy_spaces");
  migrate(db);
  expect(db.query("select id from legacy_threads").get()).toEqual({ id: "original" });
  db.close();
});

it("resumes at the failed step and never restores a cleared routing choice on later launches", () => {
  const db = new Database(":memory:");
  db.exec(`
    create table settings (key text primary key, value text not null);
    insert into settings values ('aiProvider','claude'), ('aiModel','sonnet');
    create table channel_pins (channel_id text);
    create trigger stop_upgrade after insert on settings when new.key = 'aiModels'
      begin select raise(fail, 'interrupted'); end;
  `);
  expect(() => migrate(db)).toThrow("interrupted");
  expect(version(db)).toBe(2);
  expect(db.query("select 1 from sqlite_master where name = 'channel_pins'").get()).toBeNull();
  const models = db.query("select value from settings where key = 'aiModels'");
  expect(models.get()).toBeNull();

  db.exec("drop trigger stop_upgrade");
  migrate(db);
  expect(models.get()).toEqual({ value: '{"claude":"sonnet"}' });
  db.exec("delete from settings where key = 'aiModels'");
  migrate(db);
  expect(models.get()).toBeNull();
  db.close();
});

it("leaves a database from a newer Horse release untouched", () => {
  const db = new Database(":memory:");
  db.exec("pragma user_version = 99999");
  expect(() => migrate(db)).toThrow(/99999/);
  expect(version(db)).toBe(99999);
  expect(db.query("select name from sqlite_master").all()).toEqual([]);
  db.close();
});

it("keeps existing threads unpinned when upgrading from version 5", () => {
  const db = new Database(":memory:");
  db.exec(`
    pragma user_version = 5;
    create table asks (id integer primary key, owner text, thread_id text, message_id text, question text, answer text, error text);
    insert into asks values (1,'me','t','m','Who?','Alice',null);
    create table threads (owner text, id text, space text, settled integer, last_at integer, data text);
    insert into threads values ('me', 't', 'guest', 0, 123, '{"last_viewed_at":0}');
  `);
  migrate(db);
  expect(db.query("select answer,chat from asks").get()).toEqual({ answer: "Alice", chat: null });
  expect(db.query("select id, pinned from threads").all()).toEqual([{ id: "t", pinned: 0 }]);
  db.close();
});
