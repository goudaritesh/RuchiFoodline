import { PrismaClient, RoleName, DataSourceLabel, BatchStatus, DistributorApprovalStatus, OrderStatus, PaymentStatus, PaymentMethod, StockMovementType } from '@prisma/client';
import bcrypt from 'bcryptjs';
import fs from 'node:fs';
import path from 'node:path';

if (!process.env.DATABASE_URL) {
  const rootEnv = path.resolve(process.cwd(), '../.env');
  const localEnv = path.resolve(process.cwd(), '.env');
  const envPath = fs.existsSync(localEnv) ? localEnv : fs.existsSync(rootEnv) ? rootEnv : null;
  if (envPath) {
    for (const line of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
      const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
    }
  }
}

const prisma = new PrismaClient();

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  return d;
}

async function seedRolesAndUsers() {
  const rolesData: { name: RoleName; description: string }[] = [
    { name: 'CUSTOMER', description: 'Retail e-commerce shopper' },
    { name: 'ADMIN', description: 'Platform administrator & BI analyst' },
    { name: 'INVENTORY_MANAGER', description: 'Warehouse, FEFO batch & stock manager' },
    { name: 'DISTRIBUTOR', description: 'B2B wholesale distributor' },
  ];

  const permissionCodes = [
    'catalog:read', 'catalog:write', 'orders:read', 'orders:write', 'orders:manage',
    'inventory:read', 'inventory:write', 'distributors:read', 'distributors:approve',
    'analytics:read', 'datasets:import', 'ai:use', 'users:manage',
  ];

  const roleMap = new Map<RoleName, string>();
  for (const r of rolesData) {
    const role = await prisma.role.upsert({
      where: { name: r.name },
      update: { description: r.description },
      create: r,
    });
    roleMap.set(r.name, role.id);
  }

  const permMap = new Map<string, string>();
  for (const code of permissionCodes) {
    const perm = await prisma.permission.upsert({
      where: { code },
      update: {},
      create: { code, description: `Permission for ${code}` },
    });
    permMap.set(code, perm.id);
  }

  const rolePermissions: Record<RoleName, string[]> = {
    CUSTOMER: ['catalog:read', 'orders:read', 'orders:write', 'ai:use'],
    ADMIN: permissionCodes,
    INVENTORY_MANAGER: ['catalog:read', 'inventory:read', 'inventory:write', 'analytics:read', 'ai:use'],
    DISTRIBUTOR: ['catalog:read', 'orders:read', 'orders:write', 'distributors:read'],
  };

  for (const [roleName, codes] of Object.entries(rolePermissions) as [RoleName, string[]][]) {
    const roleId = roleMap.get(roleName)!;
    for (const code of codes) {
      const permissionId = permMap.get(code)!;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId } },
        update: {},
        create: { roleId, permissionId },
      });
    }
  }

  const usersToSeed = [
    { email: 'admin@ruchifoodline.demo', pass: 'Admin@1234', fullName: 'Aarav Sharma (Portfolio Admin)', phone: '+91-9800000001', role: 'ADMIN' as RoleName },
    { email: 'inventory@ruchifoodline.demo', pass: 'Inventory@1234', fullName: 'Priya Nair (Warehouse Lead)', phone: '+91-9800000002', role: 'INVENTORY_MANAGER' as RoleName },
    { email: 'distributor@ruchifoodline.demo', pass: 'Distributor@1234', fullName: 'Kalinga Wholesale Traders', phone: '+91-9800000003', role: 'DISTRIBUTOR' as RoleName },
    { email: 'pending.dist@ruchifoodline.demo', pass: 'Distributor@1234', fullName: 'Utkal Agro Distributors', phone: '+91-9800000004', role: 'DISTRIBUTOR' as RoleName },
    { email: 'customer@ruchifoodline.demo', pass: 'Customer@1234', fullName: 'Ananya Mohanty', phone: '+91-9800000005', role: 'CUSTOMER' as RoleName },
  ];

  const userMap = new Map<string, string>();
  for (const u of usersToSeed) {
    const passwordHash = await bcrypt.hash(u.pass, 10);
    const user = await prisma.user.upsert({
      where: { email: u.email },
      update: { fullName: u.fullName, primaryRole: u.role },
      create: {
        email: u.email,
        passwordHash,
        fullName: u.fullName,
        phone: u.phone,
        primaryRole: u.role,
        isActive: true,
      },
    });
    userMap.set(u.email, user.id);

    const roleId = roleMap.get(u.role)!;
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId } },
      update: {},
      create: { userId: user.id, roleId },
    });
  }

  // Addresses for demo customer
  const customerId = userMap.get('customer@ruchifoodline.demo')!;
  const existingAddr = await prisma.address.count({ where: { userId: customerId } });
  if (existingAddr === 0) {
    await prisma.address.createMany({
      data: [
        {
          userId: customerId,
          label: 'Home',
          recipient: 'Ananya Mohanty',
          phone: '+91-9800000005',
          line1: 'Plot 42, Saheed Nagar',
          line2: 'Near BMC Bhawani Mall',
          city: 'Bhubaneswar',
          state: 'Odisha',
          postalCode: '751007',
          isDefault: true,
        },
        {
          userId: customerId,
          label: 'Office',
          recipient: 'Ananya Mohanty',
          phone: '+91-9800000005',
          line1: 'Unit 9, Infocity Tech Park',
          city: 'Bhubaneswar',
          state: 'Odisha',
          postalCode: '751024',
          isDefault: false,
        },
      ],
    });
  }

  return userMap;
}

async function seedCatalogAndInventory(userMap: Map<string, string>) {
  const categoriesSpec = [
    { name: 'Basic Spices', slug: 'basic-spices', description: 'Finely ground pure single-origin spice powders', imageUrl: '/images/ruchi/cat-basic-spices.webp' },
    { name: 'Whole Spices', slug: 'whole-spices', description: 'Aromatic whole spices for authentic tempering', imageUrl: '/images/ruchi/cat-whole-spices.webp' },
    { name: 'Blended Masalas', slug: 'blended-masalas', description: 'Traditional multi-spice curry and recipe blends', imageUrl: '/images/ruchi/cat-blended-masalas.webp' },
    { name: 'Pasta & Vermicelli', slug: 'pasta-vermicelli', description: 'Durum wheat pasta, macaroni, noodles, and vermicelli', imageUrl: '/images/ruchi/cat-pasta-vermicelli.webp' },
    { name: 'Tea & Beverages', slug: 'tea-beverages', description: 'Select CTC and orthodox tea blends', imageUrl: '/images/ruchi/prod-ruchi-tea.webp' },
    { name: 'Pantry Essentials', slug: 'pantry-essentials', description: 'Besan, jaggery powder, tamarind paste, and black salt', imageUrl: '/images/ruchi/cat-ready-mix.webp' },
    { name: 'Combo Hampers', slug: 'combo-hampers', description: 'Curated spice boxes and kitchen value bundles', imageUrl: '/images/ruchi/cat-all-products.webp' },
  ];

  const catMap = new Map<string, string>();
  for (const c of categoriesSpec) {
    const cat = await prisma.category.upsert({
      where: { slug: c.slug },
      update: { name: c.name, description: c.description, imageUrl: c.imageUrl },
      create: c,
    });
    catMap.set(c.slug, cat.id);
  }

  const productsSpec = [
    { sku: 'RCH-BSP-001', slug: 'turmeric-haldi-powder', name: 'Turmeric (Haldi) Powder', cat: 'basic-spices', basePrice: '62.00', mrp: '70.00', cost: '38.00', unit: '200g Pouch', featured: true, stock: 180, reorder: 40, expiryDays: 240, imageUrl: '/images/ruchi/prod-turmeric.webp', shortDesc: 'High-curcumin golden turmeric finely ground for daily cooking.' },
    { sku: 'RCH-BSP-002', slug: 'kashmiri-chilli-powder', name: 'Kashmiri Chilli Powder', cat: 'basic-spices', basePrice: '95.00', mrp: '110.00', cost: '58.00', unit: '100g Box', featured: true, stock: 22, reorder: 45, expiryDays: 210, imageUrl: '/images/ruchi/prod-kashmiri-chilli.webp', shortDesc: 'Vibrant natural red hue with mild, rich warmth.' },
    { sku: 'RCH-BSP-003', slug: 'coriander-dhania-powder', name: 'Coriander (Dhania) Powder', cat: 'basic-spices', basePrice: '58.00', mrp: '65.00', cost: '34.00', unit: '200g Pouch', featured: false, stock: 145, reorder: 35, expiryDays: 190, imageUrl: '/images/ruchi/prod-coriander.webp', shortDesc: 'Slow-roasted aromatic coriander seeds ground fresh.' },
    { sku: 'RCH-WSP-001', slug: 'whole-jeera-cumin-seeds', name: 'Whole Jeera (Cumin Seeds)', cat: 'whole-spices', basePrice: '115.00', mrp: '130.00', cost: '72.00', unit: '200g Pack', featured: false, stock: 95, reorder: 30, expiryDays: 300, imageUrl: '/images/ruchi/prod-jeera.webp', shortDesc: 'Bold, oil-rich cumin seeds cleaned and sortex-graded.' },
    { sku: 'RCH-BMS-001', slug: 'royal-garam-masala', name: 'Royal Garam Masala', cat: 'blended-masalas', basePrice: '84.00', mrp: '95.00', cost: '49.00', unit: '100g Pack', featured: true, stock: 16, reorder: 40, expiryDays: 12, imageUrl: '/images/ruchi/prod-garam-masala.webp', shortDesc: 'Balanced blend of cardamom, clove, cinnamon, and nutmeg.' },
    { sku: 'RCH-BMS-002', slug: 'kitchen-king-curry-masala', name: 'Curry & Sabzi Masala', cat: 'blended-masalas', basePrice: '72.00', mrp: '80.00', cost: '42.00', unit: '100g Pack', featured: false, stock: 130, reorder: 35, expiryDays: 180, imageUrl: '/images/ruchi/prod-curry-masala.webp', shortDesc: 'Everyday all-purpose Indian vegetable and gravy seasoning.' },
    { sku: 'RCH-PST-001', slug: 'durum-fusilli-pasta', name: 'Fusilli Pasta', cat: 'pasta-vermicelli', basePrice: '45.00', mrp: '50.00', cost: '26.00', unit: '250g Pack', featured: true, stock: 260, reorder: 60, expiryDays: 280, imageUrl: '/images/ruchi/prod-fusilli-pasta.webp', shortDesc: 'Spiral-shaped pasta crafted from 100% durum wheat semolina.' },
    { sku: 'RCH-PST-002', slug: 'penne-rigate-pasta', name: 'Penne Pasta', cat: 'pasta-vermicelli', basePrice: '48.00', mrp: '55.00', cost: '28.00', unit: '250g Pack', featured: false, stock: 210, reorder: 50, expiryDays: 270, imageUrl: '/images/ruchi/prod-penne-pasta.webp', shortDesc: 'Ridged tubular pasta designed to hold rich sauces.' },
    { sku: 'RCH-PST-003', slug: 'roasted-vermicelli', name: 'Roasted Vermicelli (Seviyan)', cat: 'pasta-vermicelli', basePrice: '52.00', mrp: '60.00', cost: '30.00', unit: '400g Pouch', featured: true, stock: 175, reorder: 45, expiryDays: 5, imageUrl: '/images/ruchi/prod-roasted-vermicelli.webp', shortDesc: 'Golden roasted vermicelli for quick upma and kheer.' },
    { sku: 'RCH-TEA-001', slug: 'assam-gold-ctc-tea', name: 'Assam Gold Leaf Tea', cat: 'tea-beverages', basePrice: '140.00', mrp: '160.00', cost: '88.00', unit: '250g Pack', featured: true, stock: 120, reorder: 30, expiryDays: 320, imageUrl: '/images/ruchi/prod-ruchi-tea.webp', shortDesc: 'Brisk, full-bodied Assam CTC blend for morning chai.' },
    { sku: 'RCH-PNT-001', slug: 'superfine-chana-besan', name: 'Superfine Chana Besan', cat: 'pantry-essentials', basePrice: '78.00', mrp: '88.00', cost: '48.00', unit: '500g Pouch', featured: false, stock: 190, reorder: 40, expiryDays: 25, imageUrl: '/images/ruchi/prod-besan.webp', shortDesc: 'Stone-milled Bengal gram flour for pakoras and sweets.' },
    { sku: 'RCH-PNT-002', slug: 'natural-jaggery-powder', name: 'Natural Jaggery Powder', cat: 'pantry-essentials', basePrice: '68.00', mrp: '75.00', cost: '41.00', unit: '500g Jar', featured: false, stock: 110, reorder: 30, expiryDays: 250, imageUrl: '/images/ruchi/prod-jaggery.webp', shortDesc: 'Unrefined cane jaggery powder free from synthetic additives.' },
    { sku: 'RCH-CMB-001', slug: 'daily-essentials-spice-combo', name: 'Daily Essentials Spice Combo', cat: 'combo-hampers', basePrice: '275.00', mrp: '320.00', cost: '165.00', unit: '4-Pack Box', featured: true, stock: 85, reorder: 20, expiryDays: 220, imageUrl: '/images/ruchi/prod-satvik-combo.webp', shortDesc: 'Turmeric, Chilli, Coriander, and Jeera combo box for kitchens.' },
    { sku: 'RCH-CMB-002', slug: 'veg-delight-spice-box', name: 'Veg Delight Masala Hamper', cat: 'combo-hampers', basePrice: '349.00', mrp: '399.00', cost: '210.00', unit: '6-Pack Gift Box', featured: true, stock: 60, reorder: 15, expiryDays: 240, imageUrl: '/images/ruchi/prod-tofha-combo.webp', shortDesc: 'Curated blended spice hamper for festive & everyday cooking.' },
    // Extended Ruchi Foodline Catalog (Verified across Ruchi Foodline, Amazon, Flipkart & BigBasket)
    { sku: 'RCH-BSP-004', slug: 'chilli-powder-special', name: 'Ruchi Chilli Powder Special', cat: 'basic-spices', basePrice: '36.00', mrp: '42.00', cost: '22.00', unit: '100g Pouch', featured: false, stock: 220, reorder: 50, expiryDays: 240, imageUrl: '/images/ruchi/prod-chilli-special.webp', shortDesc: 'Bold red chilli powder with vibrant natural color and balanced heat.' },
    { sku: 'RCH-BSP-005', slug: 'jeera-powder-special', name: 'Ruchi Jeera Powder Special', cat: 'basic-spices', basePrice: '38.00', mrp: '45.00', cost: '24.00', unit: '100g Pouch', featured: false, stock: 165, reorder: 40, expiryDays: 230, imageUrl: '/images/ruchi/prod-jeera-powder.webp', shortDesc: 'Slow-roasted finely ground cumin powder for curries and raitas.' },
    { sku: 'RCH-WSP-002', slug: 'mustard-seeds', name: 'Ruchi Mustard Seeds', cat: 'whole-spices', basePrice: '15.00', mrp: '20.00', cost: '9.00', unit: '100g Pack', featured: false, stock: 310, reorder: 60, expiryDays: 340, imageUrl: '/images/ruchi/prod-mustard-seeds.webp', shortDesc: 'Clean black-brown mustard seeds for crisp South & East Indian tempering.' },
    { sku: 'RCH-WSP-003', slug: 'black-pepper-whole', name: 'Ruchi Black Pepper Whole', cat: 'whole-spices', basePrice: '88.00', mrp: '98.00', cost: '56.00', unit: '50g Pack', featured: false, stock: 140, reorder: 30, expiryDays: 360, imageUrl: '/images/ruchi/prod-black-pepper-whole.webp', shortDesc: 'Bold Tellicherry-grade whole black peppercorns rich in natural piperine.' },
    { sku: 'RCH-WSP-004', slug: 'postak-poppy-seeds', name: 'Ruchi Postak (Poppy Seeds)', cat: 'whole-spices', basePrice: '150.00', mrp: '168.00', cost: '98.00', unit: '100g Pack', featured: false, stock: 95, reorder: 25, expiryDays: 300, imageUrl: '/images/ruchi/prod-poppy-seeds.webp', shortDesc: 'White poppy seeds for rich, creamy traditional Indian gravies and sweets.' },
    { sku: 'RCH-WSP-005', slug: 'elaichi-small-cardamom', name: 'Ruchi Green Elaichi (Cardamom)', cat: 'whole-spices', basePrice: '180.00', mrp: '199.00', cost: '122.00', unit: '50g Pack', featured: false, stock: 75, reorder: 20, expiryDays: 320, imageUrl: '/images/ruchi/prod-elaichi-cardamom.webp', shortDesc: 'Fragrant green cardamom pods sorted for desserts, biryani, and chai.' },
    { sku: 'RCH-WSP-006', slug: 'labang-cloves', name: 'Ruchi Labang (Whole Cloves)', cat: 'whole-spices', basePrice: '51.00', mrp: '60.00', cost: '32.00', unit: '50g Pack', featured: false, stock: 130, reorder: 30, expiryDays: 340, imageUrl: '/images/ruchi/prod-cloves.webp', shortDesc: 'Hand-picked whole aromatic cloves rich in essential oils.' },
    { sku: 'RCH-WSP-007', slug: 'kasoori-methi', name: 'Ruchi Kasoori Methi', cat: 'whole-spices', basePrice: '23.00', mrp: '28.00', cost: '14.00', unit: '25g Box', featured: false, stock: 185, reorder: 40, expiryDays: 260, imageUrl: '/images/ruchi/prod-kasoori-methi.webp', shortDesc: 'Sun-dried aromatic fenugreek leaves for dals, paneer, and parathas.' },
    { sku: 'RCH-WSP-008', slug: 'chilli-whole', name: 'Ruchi Whole Red Chillies', cat: 'whole-spices', basePrice: '43.00', mrp: '50.00', cost: '27.00', unit: '100g Pack', featured: false, stock: 155, reorder: 35, expiryDays: 290, imageUrl: '/images/ruchi/prod-chilli-whole.webp', shortDesc: 'Sun-dried whole red chillies with smoky heat and vivid crimson color.' },
    { sku: 'RCH-WSP-009', slug: 'panch-phutana', name: 'Ruchi Panch Phutana', cat: 'whole-spices', basePrice: '32.00', mrp: '38.00', cost: '19.00', unit: '100g Pack', featured: false, stock: 170, reorder: 35, expiryDays: 300, imageUrl: '/images/ruchi/prod-panch-phutan.webp', shortDesc: 'Classic 5-spice whole tempering mix of cumin, mustard, fenugreek, fennel & nigella.' },
    { sku: 'RCH-BMS-003', slug: 'chicken-masala', name: 'Ruchi Chicken Masala', cat: 'blended-masalas', basePrice: '84.00', mrp: '95.00', cost: '52.00', unit: '100g Box', featured: true, stock: 145, reorder: 35, expiryDays: 220, imageUrl: '/images/ruchi/prod-chicken-masala.webp', shortDesc: 'Rich aromatic masala blend tailored for homestyle and restaurant chicken curries.' },
    { sku: 'RCH-BMS-004', slug: 'meat-masala', name: 'Ruchi Meat Masala', cat: 'blended-masalas', basePrice: '86.00', mrp: '96.00', cost: '54.00', unit: '100g Box', featured: true, stock: 135, reorder: 35, expiryDays: 220, imageUrl: '/images/ruchi/prod-meat-masala.webp', shortDesc: 'Robust warm spice blend crafted for slow-simmered mutton and meat curries.' },
    { sku: 'RCH-BMS-005', slug: 'fish-masala', name: 'Ruchi Fish Masala', cat: 'blended-masalas', basePrice: '82.00', mrp: '92.00', cost: '50.00', unit: '100g Box', featured: false, stock: 115, reorder: 30, expiryDays: 210, imageUrl: '/images/ruchi/prod-fish-masala.webp', shortDesc: 'Zesty coastal spice seasoning formulated for crispy fish fry and fish curries.' },
    { sku: 'RCH-BMS-006', slug: 'biryani-masala', name: 'Ruchi Shahi Biryani Masala', cat: 'blended-masalas', basePrice: '60.00', mrp: '68.00', cost: '36.00', unit: '50g Box', featured: true, stock: 160, reorder: 35, expiryDays: 240, imageUrl: '/images/ruchi/prod-biryani-masala.webp', shortDesc: 'Royal blend of whole and ground spices for fragrant dum biryani.' },
    { sku: 'RCH-BMS-007', slug: 'paneer-masala', name: 'Ruchi Paneer Masala', cat: 'blended-masalas', basePrice: '40.00', mrp: '46.00', cost: '24.00', unit: '50g Box', featured: false, stock: 175, reorder: 40, expiryDays: 230, imageUrl: '/images/ruchi/prod-paneer-masala.webp', shortDesc: 'Creamy spice seasoning crafted for matar paneer and kadai paneer dishes.' },
    { sku: 'RCH-BMS-008', slug: 'pav-bhaji-masala', name: 'Ruchi Pav Bhaji Masala', cat: 'blended-masalas', basePrice: '40.00', mrp: '46.00', cost: '24.00', unit: '50g Box', featured: false, stock: 150, reorder: 35, expiryDays: 230, imageUrl: '/images/ruchi/prod-pav-bhaji-masala.webp', shortDesc: 'Street-style tangy spice mix for Mumbai-style butter pav bhaji.' },
    { sku: 'RCH-BMS-009', slug: 'sambar-powder', name: 'Ruchi Sambar Masala Powder', cat: 'blended-masalas', basePrice: '40.00', mrp: '46.00', cost: '24.00', unit: '50g Box', featured: false, stock: 165, reorder: 40, expiryDays: 240, imageUrl: '/images/ruchi/prod-sambar-masala.webp', shortDesc: 'Traditional South Indian lentil, curry leaf & fenugreek sambar spice blend.' },
    { sku: 'RCH-BMS-010', slug: 'chat-masala', name: 'Ruchi Chat Masala', cat: 'blended-masalas', basePrice: '40.00', mrp: '45.00', cost: '24.00', unit: '50g Box', featured: false, stock: 195, reorder: 40, expiryDays: 250, imageUrl: '/images/ruchi/prod-chat-masala.webp', shortDesc: 'Tangy, zesty sprinkle blended with dry mango and black salt for snacks & salads.' },
    { sku: 'RCH-BMS-011', slug: 'dum-aloo-masala', name: 'Ruchi Dum Aloo Masala', cat: 'blended-masalas', basePrice: '40.00', mrp: '45.00', cost: '24.00', unit: '50g Box', featured: false, stock: 125, reorder: 30, expiryDays: 220, imageUrl: '/images/ruchi/prod-dum-aloo-masala.webp', shortDesc: 'Rich Kashmiri-inspired spice blend for baby potato dum curries.' },
    { sku: 'RCH-BMS-012', slug: 'egg-curry-masala', name: 'Ruchi Egg Curry Masala', cat: 'blended-masalas', basePrice: '40.00', mrp: '45.00', cost: '24.00', unit: '50g Box', featured: false, stock: 130, reorder: 30, expiryDays: 220, imageUrl: '/images/ruchi/prod-egg-curry-masala.webp', shortDesc: 'Balanced onion-garlic and warm spice mix for homestyle egg masala gravies.' },
    { sku: 'RCH-BMS-013', slug: 'kitchen-king-masala', name: 'Ruchi Kitchen King Masala', cat: 'blended-masalas', basePrice: '60.00', mrp: '68.00', cost: '36.00', unit: '100g Box', featured: false, stock: 170, reorder: 40, expiryDays: 240, imageUrl: '/images/ruchi/prod-kitchen-king-masala.webp', shortDesc: 'Versatile North Indian multi-purpose vegetable curry blend.' },
    { sku: 'RCH-BMS-014', slug: 'chowmein-masala', name: 'Ruchi Chowmein Masala', cat: 'blended-masalas', basePrice: '40.00', mrp: '45.00', cost: '24.00', unit: '50g Box', featured: false, stock: 140, reorder: 35, expiryDays: 230, imageUrl: '/images/ruchi/prod-chowmein-masala.webp', shortDesc: 'Savory Indo-Chinese noodle and fried rice seasoning blend.' },
    { sku: 'RCH-BMS-015', slug: 'dalma-powder', name: 'Ruchi Dalma Powder', cat: 'blended-masalas', basePrice: '38.00', mrp: '44.00', cost: '22.00', unit: '50g Box', featured: false, stock: 155, reorder: 35, expiryDays: 210, imageUrl: '/images/ruchi/prod-dalma-powder.webp', shortDesc: 'Authentic roasted cumin-chilli Odia dalma finishing spice powder.' },
    { sku: 'RCH-BMS-016', slug: 'dal-ka-masala', name: 'Ruchi Dal Ka Masala', cat: 'blended-masalas', basePrice: '40.00', mrp: '45.00', cost: '24.00', unit: '50g Box', featured: false, stock: 145, reorder: 35, expiryDays: 220, imageUrl: '/images/ruchi/prod-dal-masala.webp', shortDesc: 'Fragrant tempering masala that elevates yellow tadka and everyday dals.' },
    { sku: 'RCH-PST-004', slug: 'macaroni-medium', name: 'Ruchi Macaroni Pasta Medium', cat: 'pasta-vermicelli', basePrice: '26.00', mrp: '32.00', cost: '16.00', unit: '200g Pouch', featured: false, stock: 240, reorder: 50, expiryDays: 300, imageUrl: '/images/ruchi/prod-macaroni-pasta.webp', shortDesc: '100% suji durum wheat elbow macaroni that stays firm and non-sticky.' },
    { sku: 'RCH-PST-005', slug: 'sun-made-vermicelli-special', name: 'Ruchi Sun Made Vermicelli Special', cat: 'pasta-vermicelli', basePrice: '29.00', mrp: '35.00', cost: '18.00', unit: '200g Pouch', featured: false, stock: 225, reorder: 45, expiryDays: 290, imageUrl: '/images/ruchi/prod-sun-vermicelli.webp', shortDesc: 'Fine unroasted wheat vermicelli crafted for classic kheer and payasam.' },
    { sku: 'RCH-PST-006', slug: 'ruchi-hakka-noodles', name: 'Ruchi Classic Noodles', cat: 'pasta-vermicelli', basePrice: '30.00', mrp: '35.00', cost: '18.00', unit: '200g Pack', featured: false, stock: 205, reorder: 45, expiryDays: 280, imageUrl: '/images/ruchi/prod-noodles.webp', shortDesc: 'Quick-cooking non-sticky noodles for stir-fries and street-style chowmein.' },
    { sku: 'RCH-TEA-002', slug: 'elaichi-chai-tea', name: 'Ruchi Elaichi Chai', cat: 'tea-beverages', basePrice: '40.00', mrp: '48.00', cost: '25.00', unit: '100g Pack', featured: false, stock: 150, reorder: 35, expiryDays: 320, imageUrl: '/images/ruchi/prod-elaichi-tea.webp', shortDesc: 'Strong Assam CTC tea infused with natural green cardamom aroma.' },
    { sku: 'RCH-TEA-003', slug: 'ruchi-jaljeera', name: 'Ruchi Tangy Jaljeera', cat: 'tea-beverages', basePrice: '40.00', mrp: '45.00', cost: '23.00', unit: '50g Pack', featured: false, stock: 165, reorder: 35, expiryDays: 270, imageUrl: '/images/ruchi/prod-jaljeera.webp', shortDesc: 'Refreshing mint, cumin & black salt beverage premix for summer coolers.' },
    { sku: 'RCH-PNT-003', slug: 'concentrated-tamarind-paste', name: 'Ruchi Concentrated Tamarind Paste', cat: 'pantry-essentials', basePrice: '99.00', mrp: '115.00', cost: '62.00', unit: '200g Jar', featured: false, stock: 110, reorder: 25, expiryDays: 260, imageUrl: '/images/ruchi/prod-tamarind-paste.webp', shortDesc: 'Thick seedless tamarind concentrate for sambar, rasam, and chutneys.' },
    { sku: 'RCH-PNT-004', slug: 'black-salt-kala-namak', name: 'Ruchi Black Salt (Kala Namak)', cat: 'pantry-essentials', basePrice: '10.00', mrp: '15.00', cost: '6.00', unit: '100g Pack', featured: false, stock: 280, reorder: 60, expiryDays: 500, imageUrl: '/images/ruchi/prod-black-salt.webp', shortDesc: 'Finely ground mineral black salt for chaats, raitas, and coolers.' },
    { sku: 'RCH-PNT-005', slug: 'instant-kheer-mix', name: 'Ruchi Instant Kheer Mix', cat: 'pantry-essentials', basePrice: '75.00', mrp: '88.00', cost: '46.00', unit: '200g Jar', featured: false, stock: 120, reorder: 25, expiryDays: 220, imageUrl: '/images/ruchi/prod-kheer-mix.webp', shortDesc: 'Creamy saffron-cardamom vermicelli kheer dessert mix ready in minutes.' },
    { sku: 'RCH-CMB-003', slug: 'whole-spices-heritage-box', name: 'Ruchi Whole Spices Heritage Hamper', cat: 'combo-hampers', basePrice: '399.00', mrp: '450.00', cost: '245.00', unit: '5-Pack Gift Box', featured: false, stock: 70, reorder: 15, expiryDays: 290, imageUrl: '/images/ruchi/prod-whole-spices-hamper.webp', shortDesc: 'Gift box featuring whole black pepper, cumin, coriander, red chillies & bay leaves.' },
    { sku: 'RCH-CMB-004', slug: 'gourmet-pasta-variety-pack', name: 'Ruchi Vermicelli & Pasta Family Pack', cat: 'combo-hampers', basePrice: '249.00', mrp: '290.00', cost: '152.00', unit: '5-Pack Box', featured: false, stock: 75, reorder: 18, expiryDays: 260, imageUrl: '/images/ruchi/prod-pasta-hamper.webp', shortDesc: 'Plain, roasted, semiya & masala suji vermicelli festive family combo.' },
    { sku: 'RCH-CMB-005', slug: 'shahi-shakahari-veg-combo', name: 'Ruchi Shahi Shakahari 7-in-1 Veg Combo', cat: 'combo-hampers', basePrice: '349.00', mrp: '399.00', cost: '215.00', unit: '7-Pack Box', featured: false, stock: 65, reorder: 15, expiryDays: 240, imageUrl: '/images/ruchi/prod-shahi-veg-combo.webp', shortDesc: 'Complete vegetarian curry kit with Paneer, Chole, Dum Aloo, Kitchen King & Curry blends.' },
  ];

  // Warehouses & Suppliers
  const whCtk = await prisma.warehouse.upsert({
    where: { code: 'WH-CTK-01' },
    update: {},
    create: {
      code: 'WH-CTK-01',
      name: 'Cuttack Central Spice Hub',
      address: 'Industrial Estate, Madhupatna',
      city: 'Cuttack',
      state: 'Odisha',
      postalCode: '753010',
      capacity: 50000,
    },
  });

  const whBbs = await prisma.warehouse.upsert({
    where: { code: 'WH-BBS-02' },
    update: {},
    create: {
      code: 'WH-BBS-02',
      name: 'Bhubaneswar Fulfillment Depot',
      address: 'Mancheswar Industrial Area',
      city: 'Bhubaneswar',
      state: 'Odisha',
      postalCode: '751010',
      capacity: 35000,
    },
  });

  const sup1 = await prisma.supplier.upsert({
    where: { code: 'SUP-SPICE-01' },
    update: {},
    create: {
      code: 'SUP-SPICE-01',
      name: 'Odisha Agro Spice Co.',
      contactPerson: 'Suresh Panda',
      email: 'supply@odishaagro.demo',
      phone: '+91-9437000101',
      address: 'Kandhamal & Cuttack Spice Park, Odisha',
      leadTimeDays: 4,
      rating: '4.75',
    },
  });

  await prisma.supplier.upsert({
    where: { code: 'SUP-GRAIN-02' },
    update: {},
    create: {
      code: 'SUP-GRAIN-02',
      name: 'Eastern Durum & Flour Mills',
      contactPerson: 'Meera Das',
      email: 'orders@easterndurum.demo',
      phone: '+91-9437000202',
      address: 'Khordha Food Park, Odisha',
      leadTimeDays: 5,
      rating: '4.60',
    },
  });

  const now = new Date();
  const invMgrId = userMap.get('inventory@ruchifoodline.demo')!;
  const prodMap = new Map<string, string>();

  for (const p of productsSpec) {
    const product = await prisma.product.upsert({
      where: { slug: p.slug },
      update: { name: p.name, basePrice: p.basePrice, mrp: p.mrp, isFeatured: p.featured },
      create: {
        categoryId: catMap.get(p.cat)!,
        sku: p.sku,
        name: p.name,
        slug: p.slug,
        shortDescription: p.shortDesc,
        description: `${p.shortDesc} Packed in hygienic moisture-barrier packaging for portfolio demonstration of Ruchi Foodline's grocery commerce & FEFO warehouse workflows.`,
        unitLabel: p.unit,
        basePrice: p.basePrice,
        mrp: p.mrp,
        costPrice: p.cost,
        isFeatured: p.featured,
        isPerishable: true,
        dataSource: DataSourceLabel.REAL_AUTHORIZED_DATA,
      },
    });
    prodMap.set(p.sku, product.id);

    // Default variant
    await prisma.productVariant.upsert({
      where: { sku: `${p.sku}-STD` },
      update: {},
      create: {
        productId: product.id,
        sku: `${p.sku}-STD`,
        name: p.unit,
        price: p.basePrice,
        mrp: p.mrp,
        isDefault: true,
      },
    });

    // Product attributes
    const existingAttrs = await prisma.productAttribute.count({ where: { productId: product.id } });
    if (existingAttrs === 0) {
      await prisma.productAttribute.createMany({
        data: [
          { productId: product.id, attrKey: 'Origin', attrValue: 'India (Demo Catalog)' },
          { productId: product.id, attrKey: 'Diet', attrValue: '100% Vegetarian' },
          { productId: product.id, attrKey: 'Pack Size', attrValue: p.unit },
        ],
      });
    }

    // Primary product image from fetched Ruchi assets
    const existingImgs = await prisma.productImage.findMany({ where: { productId: product.id } });
    if (existingImgs.length === 0) {
      await prisma.productImage.create({
        data: {
          productId: product.id,
          url: p.imageUrl,
          altText: p.name,
          isPrimary: true,
          sortOrder: 0,
        },
      });
    } else {
      await prisma.productImage.update({
        where: { id: existingImgs[0].id },
        data: { url: p.imageUrl, altText: p.name, isPrimary: true },
      });
    }

    // Inventory & FEFO Batches in WH-CTK-01
    let inv = await prisma.inventory.findFirst({
      where: { warehouseId: whCtk.id, productId: product.id, variantId: null },
    });
    if (!inv) {
      inv = await prisma.inventory.create({
        data: {
          warehouseId: whCtk.id,
          productId: product.id,
          quantityOnHand: p.stock,
          reorderLevel: p.reorder,
          reorderQuantity: Math.max(50, p.reorder * 2),
          maxStockLevel: 800,
          salesVelocity30d: '24.50',
        },
      });

      const batchNo = `B-${p.sku.slice(-3)}-A`;
      const batch = await prisma.inventoryBatch.create({
        data: {
          inventoryId: inv.id,
          batchNumber: batchNo,
          quantityReceived: p.stock,
          quantityRemaining: p.stock,
          manufacturedDate: addDays(now, -30),
          expiryDate: addDays(now, p.expiryDays),
          unitCost: p.cost,
          status: BatchStatus.ACTIVE,
        },
      });

      // Add an expired quarantined batch on Turmeric so expired stock protection is demonstrable
      if (p.sku === 'RCH-BSP-001') {
        await prisma.inventoryBatch.create({
          data: {
            inventoryId: inv.id,
            batchNumber: 'B-001-EXP',
            quantityReceived: 10,
            quantityRemaining: 10,
            manufacturedDate: addDays(now, -390),
            expiryDate: addDays(now, -10),
            unitCost: p.cost,
            status: BatchStatus.EXPIRED,
          },
        });
      }

      await prisma.stockMovement.create({
        data: {
          inventoryId: inv.id,
          batchId: batch.id,
          performedById: invMgrId,
          movementType: StockMovementType.STOCK_IN,
          quantity: p.stock,
          balanceAfter: p.stock,
          referenceType: 'INITIAL_SEED',
          notes: 'Initial portfolio seed stock',
        },
      });
    }
  }

  // Coupons
  await prisma.coupon.upsert({
    where: { code: 'RUCHI10' },
    update: {},
    create: {
      code: 'RUCHI10',
      description: '10% off on orders of Rs. 299 or more',
      discountType: 'PERCENTAGE',
      discountValue: '10.00',
      minOrderAmount: '299.00',
      maxDiscount: '150.00',
      validFrom: addDays(now, -30),
      validUntil: addDays(now, 365),
    },
  });

  await prisma.coupon.upsert({
    where: { code: 'WELCOME50' },
    update: {},
    create: {
      code: 'WELCOME50',
      description: 'Flat Rs. 50 off on orders above Rs. 499',
      discountType: 'FIXED',
      discountValue: '50.00',
      minOrderAmount: '499.00',
      validFrom: addDays(now, -30),
      validUntil: addDays(now, 365),
    },
  });

  // Sample Purchase Order
  const poExists = await prisma.purchaseOrder.findUnique({ where: { poNumber: 'PO-2026-0001' } });
  if (!poExists) {
    await prisma.purchaseOrder.create({
      data: {
        poNumber: 'PO-2026-0001',
        supplierId: sup1.id,
        warehouseId: whCtk.id,
        status: 'SUBMITTED',
        totalAmount: '5800.00',
        expectedDate: addDays(now, 3),
        notes: 'Replenishment PO for low-stock Kashmiri Chilli Powder',
        items: {
          create: [
            {
              productId: prodMap.get('RCH-BSP-002')!,
              orderedQuantity: 100,
              receivedQuantity: 0,
              unitCost: '58.00',
            },
          ],
        },
      },
    });
  }

  return { whCtk, whBbs, prodMap };
}

async function seedDistributors(
  userMap: Map<string, string>,
  whCtkId: string,
  whBbsId: string,
  prodMap: Map<string, string>,
) {
  const adminId = userMap.get('admin@ruchifoodline.demo')!;
  const distUserId = userMap.get('distributor@ruchifoodline.demo')!;
  const pendingUserId = userMap.get('pending.dist@ruchifoodline.demo')!;

  const territory = await prisma.distributorTerritory.upsert({
    where: { code: 'OD-EAST' },
    update: {},
    create: {
      code: 'OD-EAST',
      name: 'Coastal Odisha Distribution Zone',
      region: 'East India',
      state: 'Odisha',
      description: 'Cuttack, Bhubaneswar, Puri & Balasore wholesale network',
    },
  });

  await prisma.distributorTerritory.upsert({
    where: { code: 'WB-SOUTH' },
    update: {},
    create: {
      code: 'WB-SOUTH',
      name: 'South Bengal Wholesale Zone',
      region: 'East India',
      state: 'West Bengal',
      description: 'Kolkata & Howrah wholesale network',
    },
  });

  const approvedDist = await prisma.distributorProfile.upsert({
    where: { userId: distUserId },
    update: {},
    create: {
      userId: distUserId,
      territoryId: territory.id,
      approvedById: adminId,
      companyName: 'Kalinga Wholesale Traders Pvt Ltd',
      gstNumber: '21AABCK1234F1Z5',
      licenseNumber: 'FSSAI-2202600100045',
      approvalStatus: DistributorApprovalStatus.APPROVED,
      creditLimit: '500000.00',
      outstandingBalance: '14500.00',
      approvedAt: new Date(),
    },
  });

  await prisma.distributorProfile.upsert({
    where: { userId: pendingUserId },
    update: {},
    create: {
      userId: pendingUserId,
      territoryId: territory.id,
      companyName: 'Utkal Agro Distributors',
      gstNumber: '21AAACU9988D1Z2',
      licenseNumber: 'FSSAI-2202600100999',
      approvalStatus: DistributorApprovalStatus.PENDING,
      creditLimit: '200000.00',
      outstandingBalance: '0.00',
    },
  });

  await prisma.distributorWarehouse.upsert({
    where: { distributorId_warehouseId: { distributorId: approvedDist.id, warehouseId: whCtkId } },
    update: {},
    create: { distributorId: approvedDist.id, warehouseId: whCtkId, isPrimary: true },
  });

  await prisma.distributorWarehouse.upsert({
    where: { distributorId_warehouseId: { distributorId: approvedDist.id, warehouseId: whBbsId } },
    update: {},
    create: { distributorId: approvedDist.id, warehouseId: whBbsId, isPrimary: false },
  });

  // Wholesale pricing for all products
  const products = await prisma.product.findMany();
  for (const prod of products) {
    const wholesale = (Number(prod.basePrice) * 0.76).toFixed(2);
    await prisma.distributorPricing.upsert({
      where: { distributorId_productId: { distributorId: approvedDist.id, productId: prod.id } },
      update: { wholesalePrice: wholesale },
      create: {
        distributorId: approvedDist.id,
        productId: prod.id,
        wholesalePrice: wholesale,
        minOrderQuantity: 10,
      },
    });
  }

  // Initial wholesale order
  const distOrderExists = await prisma.distributorOrder.findUnique({
    where: { orderNumber: 'DIST-2026-0001' },
  });
  if (!distOrderExists) {
    const turmericId = prodMap.get('RCH-BSP-001')!;
    const pastaId = prodMap.get('RCH-PST-001')!;
    const distOrder = await prisma.distributorOrder.create({
      data: {
        orderNumber: 'DIST-2026-0001',
        distributorId: approvedDist.id,
        warehouseId: whCtkId,
        status: OrderStatus.DELIVERED,
        paymentStatus: PaymentStatus.PENDING,
        totalAmount: '14500.00',
        invoiceNumber: 'INV-DIST-2026-0001',
        trackingNumber: 'TRK-DIST-8801',
        items: {
          create: [
            { productId: turmericId, quantity: 200, unitPrice: '47.12', lineTotal: '9424.00' },
            { productId: pastaId, quantity: 148, unitPrice: '34.30', lineTotal: '5076.00' },
          ],
        },
      },
    });

    await prisma.distributorPayment.create({
      data: {
        distributorId: approvedDist.id,
        distributorOrderId: distOrder.id,
        amount: '5000.00',
        method: PaymentMethod.BANK_TRANSFER,
        status: PaymentStatus.SUCCESS,
        referenceNumber: 'NEFT-SEED-2026001',
        paidAt: new Date(),
      },
    });
  }
}

async function seedIsolatedDatasets(userMap: Map<string, string>) {
  const adminId = userMap.get('admin@ruchifoodline.demo')!;
  const rootDir = path.resolve(process.cwd(), '..');
  const datasetsDir = fs.existsSync(path.join(rootDir, 'datasets'))
    ? path.join(rootDir, 'datasets')
    : path.resolve(process.cwd(), 'datasets');

  await prisma.dataSource.upsert({
    where: { sourceLabel: DataSourceLabel.REAL_AUTHORIZED_DATA },
    update: { importStatus: 'IMPORTED', dataQualityStatus: 'CLEAN' },
    create: {
      sourceLabel: DataSourceLabel.REAL_AUTHORIZED_DATA,
      sourceName: 'Portfolio Transactional Demo Database',
      sourceType: 'LIVE_COMMERCE_AND_WAREHOUSE',
      recordCount: 49,
      importStatus: 'IMPORTED',
      dataQualityStatus: 'CLEAN',
      description: 'Live interactive orders, warehouse inventory, FEFO batches, and wholesale distributor orders created within the portfolio platform.',
    },
  });

  // 1. SAMPLE_SALES_DATASET (K_class_sales_clean.csv)
  const salesProc = path.join(datasetsDir, 'processed', 'sales_cleaned.csv');
  const salesRaw = path.join(datasetsDir, 'raw', 'K_class_sales_clean.csv');
  const salesPath = fs.existsSync(salesProc) ? salesProc : salesRaw;

  const salesSource = await prisma.dataSource.upsert({
    where: { sourceLabel: DataSourceLabel.SAMPLE_SALES_DATASET },
    update: {},
    create: {
      sourceLabel: DataSourceLabel.SAMPLE_SALES_DATASET,
      sourceName: 'External Sample Retail Outlet Sales Dataset',
      fileName: 'K_class_sales_clean.csv',
      importDate: new Date(),
      sourceType: 'EXTERNAL_SAMPLE_CSV',
      recordCount: 0,
      importStatus: 'IMPORTED',
      dataQualityStatus: 'UNVERIFIED_EXTERNAL',
      description: 'Unverified external sample sales dataset used solely for retail outlet sales analytics and ML sales-value regression demos. Never joined automatically with inventory dataset or real commerce orders.',
    },
  });

  const existingSalesCount = await prisma.importedSalesRecord.count({
    where: { dataSourceId: salesSource.id },
  });

  if (existingSalesCount === 0 && fs.existsSync(salesPath)) {
    const lines = fs.readFileSync(salesPath, 'utf-8').split(/\r?\n/).filter(Boolean);
    const header = parseCsvLine(lines[0]);
    const idx = (col: string) => header.indexOf(col);
    const fatMap: Record<string, string> = { lf: 'Low Fat', 'low fat': 'Low Fat', reg: 'Regular', regular: 'Regular' };

    const records = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      if (cols.length < 13) continue;
      const rawFat = cols[idx('Item_Fat_Content_Raw')] || cols[idx('Item_Fat_Content')];
      const normFat = fatMap[rawFat.toLowerCase()] || rawFat;
      const locRaw = cols[idx('Outlet_Location_Type')];
      const locNorm = locRaw === 'Tier1' ? 'Tier 1' : locRaw;

      records.push({
        dataSourceId: salesSource.id,
        sourceLabel: DataSourceLabel.SAMPLE_SALES_DATASET,
        rowIndex: i,
        itemIdentifier: cols[idx('Item_Identifier')],
        itemWeight: Number(cols[idx('Item_Weight')] || 0).toFixed(4),
        itemFatContentRaw: rawFat,
        itemFatContent: normFat,
        itemVisibility: Number(cols[idx('Item_Visibility')] || 0).toFixed(8),
        itemType: cols[idx('Item_Type')],
        itemMrp: Number(cols[idx('Item_MRP')] || 0).toFixed(2),
        outletIdentifier: cols[idx('Outlet_Identifier')],
        outletEstablishmentYear: parseInt(cols[idx('Outlet_Establishment_Year')] || '1999', 10),
        outletSize: cols[idx('Outlet_Size')],
        outletLocationType: locNorm,
        outletType: cols[idx('Outlet_Type')],
        itemOutletSales: Number(cols[idx('Item_Outlet_Sales')] || 0).toFixed(4),
        profit: Number(cols[idx('Profit')] || 0).toFixed(4),
      });
    }

    for (let i = 0; i < records.length; i += 500) {
      await prisma.importedSalesRecord.createMany({ data: records.slice(i, i + 500) });
    }

    await prisma.dataSource.update({
      where: { id: salesSource.id },
      data: { recordCount: records.length, importDate: new Date(), importStatus: 'IMPORTED', dataQualityStatus: 'CLEANED_WITH_WARNINGS' },
    });

    await prisma.datasetImport.create({
      data: {
        dataSourceId: salesSource.id,
        uploadedById: adminId,
        fileName: 'K_class_sales_clean.csv',
        rawFilePath: 'datasets/raw/K_class_sales_clean.csv',
        processedFilePath: 'datasets/processed/sales_cleaned.csv',
        totalRows: records.length,
        validRows: records.length,
        rejectedRows: 0,
        importStatus: 'IMPORTED',
        dataQualityStatus: 'CLEANED_WITH_WARNINGS',
        transformations: ['Normalized Item_Fat_Content variants', 'Normalized Tier1 -> Tier 1', 'Imputed 0.0 weights'],
      },
    });
  }

  // 2. SAMPLE_INVENTORY_DATASET (Grocery_Inventory_and_Sales_Dataset.csv)
  const invProc = path.join(datasetsDir, 'processed', 'inventory_cleaned.csv');
  const invRaw = path.join(datasetsDir, 'raw', 'Grocery_Inventory_and_Sales_Dataset.csv');
  const invPath = fs.existsSync(invProc) ? invProc : invRaw;

  const invSource = await prisma.dataSource.upsert({
    where: { sourceLabel: DataSourceLabel.SAMPLE_INVENTORY_DATASET },
    update: {},
    create: {
      sourceLabel: DataSourceLabel.SAMPLE_INVENTORY_DATASET,
      sourceName: 'External Sample Grocery Inventory Dataset',
      fileName: 'Grocery_Inventory_and_Sales_Dataset.csv',
      importDate: new Date(),
      sourceType: 'EXTERNAL_SAMPLE_CSV',
      recordCount: 0,
      importStatus: 'IMPORTED',
      dataQualityStatus: 'UNVERIFIED_EXTERNAL',
      description: 'Unverified external sample inventory dataset used for stock intelligence, expiry risk, supplier concentration, and rule-based reorder demos. Kept strictly isolated from sales and live tables.',
    },
  });

  const existingInvCount = await prisma.importedInventoryRecord.count({
    where: { dataSourceId: invSource.id },
  });

  if (existingInvCount === 0 && fs.existsSync(invPath)) {
    const lines = fs.readFileSync(invPath, 'utf-8').split(/\r?\n/).filter(Boolean);
    const header = parseCsvLine(lines[0]);
    const idx = (col: string) => header.indexOf(col);
    const catIdx = idx('Category') >= 0 ? idx('Category') : idx('Catagory');

    const records = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]);
      if (cols.length < 16) continue;
      const rawPrice = cols[idx('Unit_Price')].replace(/[^0-9.\-]/g, '');
      const rawCat = cols[catIdx] || '';
      records.push({
        dataSourceId: invSource.id,
        sourceLabel: DataSourceLabel.SAMPLE_INVENTORY_DATASET,
        rowIndex: i,
        productId: cols[idx('Product_ID')],
        productName: cols[idx('Product_Name')],
        categoryRaw: rawCat || null,
        category: rawCat || 'Uncategorized',
        supplierId: cols[idx('Supplier_ID')],
        supplierName: cols[idx('Supplier_Name')],
        stockQuantity: parseInt(cols[idx('Stock_Quantity')] || '0', 10),
        reorderLevel: parseInt(cols[idx('Reorder_Level')] || '0', 10),
        reorderQuantity: parseInt(cols[idx('Reorder_Quantity')] || '0', 10),
        unitPrice: Number(rawPrice || 0).toFixed(2),
        dateReceived: new Date(cols[idx('Date_Received')]),
        lastOrderDate: new Date(cols[idx('Last_Order_Date')]),
        expirationDate: new Date(cols[idx('Expiration_Date')]),
        warehouseLocation: cols[idx('Warehouse_Location')],
        salesVolume: parseInt(cols[idx('Sales_Volume')] || '0', 10),
        inventoryTurnoverRate: parseInt(cols[idx('Inventory_Turnover_Rate')] || '0', 10),
        status: cols[idx('Status')],
      });
    }

    for (let i = 0; i < records.length; i += 500) {
      await prisma.importedInventoryRecord.createMany({ data: records.slice(i, i + 500) });
    }

    await prisma.dataSource.update({
      where: { id: invSource.id },
      data: { recordCount: records.length, importDate: new Date(), importStatus: 'IMPORTED', dataQualityStatus: 'CLEANED_WITH_WARNINGS' },
    });

    await prisma.datasetImport.create({
      data: {
        dataSourceId: invSource.id,
        uploadedById: adminId,
        fileName: 'Grocery_Inventory_and_Sales_Dataset.csv',
        rawFilePath: 'datasets/raw/Grocery_Inventory_and_Sales_Dataset.csv',
        processedFilePath: 'datasets/processed/inventory_cleaned.csv',
        totalRows: records.length,
        validRows: records.length,
        rejectedRows: 0,
        importStatus: 'IMPORTED',
        dataQualityStatus: 'CLEANED_WITH_WARNINGS',
        transformations: ['Corrected Catagory -> Category', 'Parsed currency Unit_Price', 'Filled missing Category with Uncategorized', 'Parsed ISO dates'],
      },
    });
  }
}

async function main() {
  console.log('Seeding Ruchi Foodline portfolio database...');
  const userMap = await seedRolesAndUsers();
  const { whCtk, whBbs, prodMap } = await seedCatalogAndInventory(userMap);
  await seedDistributors(userMap, whCtk.id, whBbs.id, prodMap);
  await seedIsolatedDatasets(userMap);
  console.log('Database seeding completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
