import { pgTable, text, serial, timestamp, integer, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { usersTable } from "./users";

export const contractsTable = pgTable("contracts", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").references(() => usersTable.id, { onDelete: "set null" }),
  filename: text("filename").notNull(),
  fileType: text("file_type").notNull(),
  status: text("status").notNull().default("processing"),
  summary: text("summary"),
  riskScore: integer("risk_score"),
  riskLevel: text("risk_level"),
  contractType: text("contract_type"),
  parties: text("parties"),
  rawText: text("raw_text"),
  fixedText: text("fixed_text"),
  fixPaid: boolean("fix_paid").notNull().default(false),
  isFavorite: boolean("is_favorite").notNull().default(false),
  fixCheckoutSessionId: text("fix_checkout_session_id"),
  fileSize: integer("file_size"),
  analyzeCheckoutSessionId: text("analyze_checkout_session_id"),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
});

export const redFlagsTable = pgTable("red_flags", {
  id: serial("id").primaryKey(),
  contractId: integer("contract_id").notNull().references(() => contractsTable.id, { onDelete: "cascade" }),
  severity: text("severity").notNull(),
  clause: text("clause").notNull(),
  explanation: text("explanation").notNull(),
  category: text("category").notNull(),
});

export const keyDatesTable = pgTable("key_dates", {
  id: serial("id").primaryKey(),
  contractId: integer("contract_id").notNull().references(() => contractsTable.id, { onDelete: "cascade" }),
  description: text("description").notNull(),
  date: text("date"),
  type: text("type").notNull(),
});

export const missingClausesTable = pgTable("missing_clauses", {
  id: serial("id").primaryKey(),
  contractId: integer("contract_id").notNull().references(() => contractsTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull(),
  severity: text("severity").notNull(),
});

export const contractMessagesTable = pgTable("contract_messages", {
  id: serial("id").primaryKey(),
  contractId: integer("contract_id").notNull().references(() => contractsTable.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertContractSchema = createInsertSchema(contractsTable).omit({ id: true, uploadedAt: true });
export type InsertContract = z.infer<typeof insertContractSchema>;
export type Contract = typeof contractsTable.$inferSelect;

export const insertRedFlagSchema = createInsertSchema(redFlagsTable).omit({ id: true });
export type InsertRedFlag = z.infer<typeof insertRedFlagSchema>;
export type RedFlag = typeof redFlagsTable.$inferSelect;

export const insertKeyDateSchema = createInsertSchema(keyDatesTable).omit({ id: true });
export type InsertKeyDate = z.infer<typeof insertKeyDateSchema>;
export type KeyDate = typeof keyDatesTable.$inferSelect;

export const insertMissingClauseSchema = createInsertSchema(missingClausesTable).omit({ id: true });
export type InsertMissingClause = z.infer<typeof insertMissingClauseSchema>;
export type MissingClause = typeof missingClausesTable.$inferSelect;

export const insertContractMessageSchema = createInsertSchema(contractMessagesTable).omit({ id: true, createdAt: true });
export type InsertContractMessage = z.infer<typeof insertContractMessageSchema>;
export type ContractMessage = typeof contractMessagesTable.$inferSelect;
