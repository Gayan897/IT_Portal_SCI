import { Injectable, NotFoundException } from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';

@Injectable()
export class DepartmentsService {
  private readonly COLLECTION = 'departments';

  constructor(private firebaseService: FirebaseService) {}

  async create(data: { name: string; description?: string; managerId?: string }) {
    const id = this.firebaseService.generateId(this.COLLECTION);
    const now = new Date().toISOString();
    const dept = {
      id, name: data.name, description: data.description || '',
      managerId: data.managerId || '', isActive: true,
      createdAt: now, updatedAt: now,
    };
    await this.firebaseService.doc(this.COLLECTION, id).set(dept);
    return dept;
  }

  async findAll() {
    const snapshot = await this.firebaseService
      .collection(this.COLLECTION)
      .where('isActive', '==', true)
      .orderBy('name')
      .get();
    return snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
  }

  async findById(id: string) {
    const doc = await this.firebaseService.doc(this.COLLECTION, id).get();
    if (!doc.exists) throw new NotFoundException('Department not found');
    return { id: doc.id, ...doc.data() };
  }

  async update(id: string, data: Partial<any>) {
    await this.findById(id);
    await this.firebaseService.doc(this.COLLECTION, id).update({
      ...data, updatedAt: new Date().toISOString(),
    });
    return this.findById(id);
  }

  async remove(id: string) {
    await this.findById(id);
    await this.firebaseService.doc(this.COLLECTION, id).update({ isActive: false });
    return { message: 'Department deactivated' };
  }
}

