import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { config as loadEnv } from "dotenv";
import { resolve } from "node:path";
import {
  PERMISSIONS,
  ROLE_DEFINITIONS,
  ROLE_KEYS,
  ROLE_PERMISSION_MATRIX,
  type RoleKey,
} from "@jms/shared";

loadEnv({ path: resolve(__dirname, "../../../.env") });

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is not configured.");
}

const adapter = new PrismaPg({
  connectionString: databaseUrl,
});

const prisma = new PrismaClient({ adapter });

async function main() {
  for (const permission of Object.values(PERMISSIONS)) {
    await prisma.permission.upsert({
      where: { key: permission },
      update: {},
      create: {
        key: permission,
        description: permission.replaceAll(".", " "),
      },
    });
  }

  for (const [roleKey, permissions] of Object.entries(
    ROLE_PERMISSION_MATRIX,
  ) as Array<[RoleKey, (typeof ROLE_PERMISSION_MATRIX)[RoleKey]]>) {
    const definition = ROLE_DEFINITIONS[roleKey];

    const role = await prisma.role.upsert({
      where: { key: roleKey },
      update: {
        name: definition.label,
        active: true,
        systemRole: true,
      },
      create: {
        key: roleKey,
        name: definition.label,
        active: true,
        systemRole: true,
      },
    });

    await prisma.rolePermission.deleteMany({
      where: {
        roleId: role.id,
        permission: {
          key: { notIn: permissions },
        },
      },
    });

    for (const permissionKey of permissions) {
      const permission = await prisma.permission.findUniqueOrThrow({
        where: { key: permissionKey },
      });

      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: role.id,
            permissionId: permission.id,
          },
        },
        update: {},
        create: {
          roleId: role.id,
          permissionId: permission.id,
        },
      });
    }
  }

  console.log("Permissions and role-permission mappings synchronized.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
