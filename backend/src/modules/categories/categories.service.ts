import { Injectable, NotFoundException } from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';

@Injectable()
export class CategoriesService {
  private readonly COLLECTION = 'categories';

  constructor(private firebaseService: FirebaseService) {}

  async findAll(includeInactive = false) {
    const snap = await this.firebaseService.collection(this.COLLECTION).get();
    const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }));
    return list
      .filter((c) => includeInactive || c.isActive !== false)
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  }

  async seedDefaults() {
    const defaults = [
      {
        name: 'Hardware & Devices',
        description: 'Laptops, desktops, monitors, printers, mobile phones & peripherals',
        subcategories: ['Laptop / Desktop', 'Mobile Phone / SIM', 'Printer / Scanner', 'Charger / Battery', 'Peripheral / Mouse / Keyboard'],
      },
      {
        name: 'Software & Applications',
        description: 'Operating system, Microsoft Office, ERP, antivirus & license requests',
        subcategories: ['OS / Windows Issue', 'Microsoft 365 / Office', 'Software Installation', 'License Renewal', 'ERP / Internal App'],
      },
      {
        name: 'Network & Connectivity',
        description: 'Wi-Fi, LAN, VPN, firewall, router and internet troubleshooting',
        subcategories: ['Wi-Fi / LAN Down', 'VPN Access', 'Firewall / Port', 'Slow Internet'],
      },
      {
        name: 'Accounts, Email & Access',
        description: 'Active Directory, email setup, password resets and role permissions',
        subcategories: ['Password Reset', 'New Email Account', 'Shared Mailbox / Group', 'Portal Access / Permissions'],
      },
      {
        name: 'IT Asset Request',
        description: 'New employee equipment provisioning and hardware replacement requests',
        subcategories: ['New Joiner Kit', 'Hardware Upgrade', 'Mobile Device Request', 'Accessory Request'],
      },
    ];

    const existing = await this.findAll(true);
    const existingNames = new Set(existing.map((c) => String(c.name || '').toLowerCase()));
    const created: any[] = [];

    for (const item of defaults) {
      if (!existingNames.has(item.name.toLowerCase())) {
        created.push(await this.create(item));
      }
    }

    return { createdCount: created.length, categories: await this.findAll(true) };
  }

  async findById(id: string) {
    const doc = await this.firebaseService.doc(this.COLLECTION, id).get();
    if (!doc.exists) throw new NotFoundException('Category not found');
    return { id: doc.id, ...doc.data() };
  }

  async create(data: { name: string; description?: string; subcategories?: string[] }) {
    const id = this.firebaseService.generateId(this.COLLECTION);
    const now = new Date().toISOString();
    const cat = {
      id,
      name: data.name,
      description: data.description || '',
      subcategories: data.subcategories || [],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    await this.firebaseService.doc(this.COLLECTION, id).set(cat);
    return cat;
  }

  async update(id: string, data: any) {
    await this.findById(id);
    await this.firebaseService.doc(this.COLLECTION, id).update({
      ...data,
      updatedAt: new Date().toISOString(),
    });
    return this.findById(id);
  }

  async remove(id: string) {
    await this.findById(id);
    await this.firebaseService.doc(this.COLLECTION, id).delete();
    return { deleted: true, id };
  }
}

