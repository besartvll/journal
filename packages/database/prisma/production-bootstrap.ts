import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import * as argon2 from "argon2";
import {
  PERMISSIONS,
  ROLE_DEFINITIONS,
  ROLE_KEYS,
  ROLE_PERMISSION_MATRIX,
  type RoleKey,
} from "@jms/shared";
import { parseJelClassificationXml } from "../src/jel-classification";
import { seedJelCodes } from "../src/jel-seed";

function required(key: string): string {
  const value = process.env[key];
  if (!value || !value.trim()) throw new Error("Missing " + key);
  return value;
}

if (process.env.NODE_ENV !== "production") {
  throw new Error("Production bootstrap requires NODE_ENV=production.");
}
const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: required("DATABASE_URL") }),
});

async function reference() {
  for (const key of Object.values(PERMISSIONS)) {
    await prisma.permission.upsert({
      where: { key },
      update: {},
      create: { key, description: key.replaceAll(".", " ") },
    });
  }
  for (const [key, permissions] of Object.entries(
    ROLE_PERMISSION_MATRIX,
  ) as Array<[RoleKey, (typeof ROLE_PERMISSION_MATRIX)[RoleKey]]>) {
    const name = ROLE_DEFINITIONS[key].label;
    const role = await prisma.role.upsert({
      where: { key },
      update: { name, active: true, systemRole: true },
      create: { key, name, active: true, systemRole: true },
    });
    await prisma.rolePermission.deleteMany({
      where: { roleId: role.id, permission: { key: { notIn: permissions } } },
    });
    for (const permissionKey of permissions) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { key: permissionKey },
      });
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: { roleId: role.id, permissionId: permission.id },
        },
        update: {},
        create: { roleId: role.id, permissionId: permission.id },
      });
    }
  }
  for (const [iso2, name] of [
    ["XK", "Kosovo"],
    ["AL", "Albania"],
    ["US", "United States"],
    ["GB", "United Kingdom"],
    ["DE", "Germany"],
  ]) {
    await prisma.country.upsert({
      where: { iso2 },
      update: {},
      create: { iso2, name },
    });
  }
  const xml = await readFile(
    resolve(__dirname, "../data/jel-classification.xml"),
    "utf8",
  );
  await seedJelCodes(prisma, parseJelClassificationXml(xml));
  console.log("Production reference data initialized.");
}

async function admin() {
  const email = required("ADMIN_EMAIL").trim().toLowerCase();
  const password = required("ADMIN_PASSWORD");
  const pepper = required("PASSWORD_PEPPER");
  if (
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    /@example\.(com|org|net)$/.test(email)
  ) {
    throw new Error("Use a real administrator email.");
  }
  if (password.length < 16 || pepper.length < 16) {
    throw new Error(
      "Administrator password and pepper must have at least 16 characters.",
    );
  }
  const firstName = (process.env.ADMIN_FIRST_NAME || "System").trim();
  const lastName = (process.env.ADMIN_LAST_NAME || "Administrator").trim();
  const passwordHash = await argon2.hash(password + pepper);
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1::int FROM pg_advisory_xact_lock(734251)`;
    const role = await tx.role.findUniqueOrThrow({
      where: { key: ROLE_KEYS.systemAdministrator },
    });
    const existingAdmin = await tx.userRole.findFirst({
      where: {
        roleId: role.id,
        journalId: null,
        active: true,
        user: { active: true, deletedAt: null },
      },
    });
    if (existingAdmin) {
      throw new Error(
        "An active administrator already exists; no account was changed.",
      );
    }
    if (await tx.user.findUnique({ where: { email } })) {
      throw new Error(
        "Email already exists; no privileges or credentials were changed.",
      );
    }
    const user = await tx.user.create({
      data: {
        email,
        firstName,
        lastName,
        fullName: firstName + " " + lastName,
        passwordHash,
        emailVerifiedAt: new Date(),
      },
    });
    await tx.userRole.create({
      data: {
        userId: user.id,
        roleId: role.id,
        journalId: null,
        active: true,
        primary: true,
      },
    });
    const registered = await tx.role.findUniqueOrThrow({
      where: { key: ROLE_KEYS.registeredUser },
    });
    await tx.userRole.create({
      data: {
        userId: user.id,
        roleId: registered.id,
        journalId: null,
        active: true,
        primary: false,
      },
    });
  });
  console.log(
    "Initial administrator created. No existing account was modified.",
  );
}

async function main() {
  if (process.argv[2] === "reference") await reference();
  else if (process.argv[2] === "admin") await admin();
  else throw new Error("Use reference or admin.");
}

main()
  .catch((error: unknown) => {
    console.error(
      error instanceof Error ? error.message : "Production bootstrap failed.",
    );
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
