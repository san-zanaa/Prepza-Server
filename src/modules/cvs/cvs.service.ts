import { ObjectId, type Collection } from "mongodb";
import { getDb } from "../../config/database.js";
import { ApiError } from "../../utils/ApiError.js";
import type { Cv } from "./cvs.schemas.js";

interface CvRecord {
  _id: ObjectId;
  ownerId: string;
  title: string;
  revision: number;
  updatedAt: Date;
  cv: Cv;
}

let indexReady: Promise<string> | undefined;

async function collection(): Promise<Collection<CvRecord>> {
  const result = getDb().collection<CvRecord>("user_cvs");
  indexReady ??= result.createIndex({ ownerId: 1, updatedAt: -1 }).catch((error: unknown) => {
    indexReady = undefined;
    throw error;
  });
  await indexReady;
  return result;
}

function summary(doc: Pick<CvRecord, "_id" | "title" | "updatedAt" | "revision">) {
  return { id: doc._id.toHexString(), title: doc.title, revision: doc.revision, updatedAt: doc.updatedAt.toISOString() };
}

function saved(doc: CvRecord) {
  return { ...summary(doc), cv: doc.cv };
}

async function missedWrite(cvs: Collection<CvRecord>, key: { _id: ObjectId; ownerId: string }): Promise<never> {
  const existing = await cvs.findOne(key, { projection: { _id: 1 } });
  if (existing) throw ApiError.conflict("CV has been updated since it was opened");
  throw ApiError.notFound("CV not found");
}

export async function listCvs(ownerId: string) {
  const cvs = await collection();
  const list = await cvs.find<Pick<CvRecord, "_id" | "title" | "revision" | "updatedAt">>(
    { ownerId },
    { projection: { title: 1, revision: 1, updatedAt: 1 }, sort: { updatedAt: -1, _id: -1 } }
  ).toArray();
  return list.map(summary);
}

export async function readCv(ownerId: string, id: string) {
  const cv = await (await collection()).findOne({ _id: new ObjectId(id), ownerId });
  if (!cv) throw ApiError.notFound("CV not found");
  return saved(cv);
}

export async function createCv(ownerId: string, cv: Cv) {
  const doc = { _id: new ObjectId(), ownerId, title: cv.title, cv, revision: 1, updatedAt: new Date() };
  await (await collection()).insertOne(doc);
  return saved(doc);
}

export async function updateCv(ownerId: string, id: string, revision: number, cv: Cv) {
  const cvs = await collection();
  const key = { _id: new ObjectId(id), ownerId };
  const doc = await cvs.findOneAndUpdate(
    { ...key, revision },
    { $set: { title: cv.title, cv, updatedAt: new Date() }, $inc: { revision: 1 } },
    { returnDocument: "after" }
  );
  if (!doc) return missedWrite(cvs, key);
  return saved(doc);
}

export async function deleteCv(ownerId: string, id: string, revision: number) {
  const cvs = await collection();
  const key = { _id: new ObjectId(id), ownerId };
  const result = await cvs.deleteOne({ ...key, revision });
  if (!result.deletedCount) return missedWrite(cvs, key);
}
