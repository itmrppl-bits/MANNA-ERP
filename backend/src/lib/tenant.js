/**
 * One MongoDB database per company.
 *
 * The main database (the one named in MONGODB_URI) holds only the list of companies and the users.
 * Everything else – masters, documents, stock, journal, audit trail, roles – lives in the company's
 * own database. A request is tied to one company when the user signs in; `runInCompany` remembers
 * that company for everything the request does, and the models below read and write its database.
 *
 * Code that touches a company model outside `runInCompany` fails at once, so a query can never fall
 * through to another company's data by accident.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import mongoose from 'mongoose';

const chosen = new AsyncLocalStorage();
const schemas = new Map();

/** Run `fn` (and everything it awaits) inside one company. `company` is a row of the companies list. */
export function runInCompany(company, fn) {
  if (!company?.dbName) throw new Error('runInCompany needs a company with a database name');
  return chosen.run({ company }, fn);
}

export const currentCompany = () => chosen.getStore()?.company || null;

function connectionOf(company) {
  const conn = mongoose.connection.useDb(company.dbName, { useCache: true });
  // every model on the connection, so a model can always find the others
  for (const [name, schema] of schemas) if (!conn.models[name]) conn.model(name, schema);
  return conn;
}

function live(name) {
  const company = currentCompany();
  if (!company) throw new Error(`No company is chosen for this work (${name}). Wrap it in runInCompany().`);
  return connectionOf(company).models[name];
}

/**
 * Declare a model that lives in each company's database. Used like a normal Mongoose model:
 * `Item.find()`, `new Item()`, `Item.create()` all go to the company the request belongs to.
 */
export function tenantModel(name, schema) {
  schemas.set(name, schema);
  return new Proxy(function CompanyModel() {}, {
    get(_target, prop) {
      if (prop === 'modelName') return name;
      if (prop === 'schema') return schema;
      if (typeof prop === 'symbol' || prop === 'prototype' || prop === 'then') return undefined;
      const model = live(name);
      const value = model[prop];
      return typeof value === 'function' ? value.bind(model) : value;
    },
    construct(_target, args) {
      const Model = live(name);
      return new Model(...args);
    },
  });
}

/** Build the indexes (unique codes and numbers) of the current company's database. */
export async function buildCompanyIndexes() {
  const company = currentCompany();
  if (!company) throw new Error('No company is chosen');
  const conn = connectionOf(company);
  for (const name of schemas.keys()) await conn.models[name].createIndexes();
}

/** Remove a company's database for good. Only the seed's reset uses this. */
export async function dropCompanyDatabase(dbName) {
  await mongoose.connection.useDb(dbName).dropDatabase();
}
