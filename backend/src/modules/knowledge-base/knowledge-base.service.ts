import { Injectable, NotFoundException } from '@nestjs/common';
import { FirebaseService } from '../../firebase/firebase.service';
import { ArticleStatus } from '../../common/interfaces/types';

@Injectable()
export class KnowledgeBaseService {
  private readonly COLLECTION = 'kb_articles';

  constructor(private firebaseService: FirebaseService) {}

  private async generateArticleNumber(): Promise<string> {
    const counterRef = this.firebaseService.doc('counters', 'articles');
    return this.firebaseService.runTransaction(async (transaction) => {
      const counterDoc = await transaction.get(counterRef);
      let count = 1;
      if (counterDoc.exists) {
        count = (counterDoc.data()?.count || 0) + 1;
      }
      transaction.set(counterRef, { count }, { merge: true });
      return `KB-${String(count).padStart(5, '0')}`;
    });
  }

  async create(data: any, user: any) {
    const articleNumber = await this.generateArticleNumber();
    const id = this.firebaseService.generateId(this.COLLECTION);
    const now = new Date().toISOString();

    const article = {
      id,
      articleNumber,
      title: data.title,
      content: data.content,
      category: data.category || 'General',
      tags: data.tags || [],
      status: ArticleStatus.PUBLISHED,
      authorId: user.sub,
      authorName: user.displayName,
      viewCount: 0,
      helpfulCount: 0,
      notHelpfulCount: 0,
      createdAt: now,
      updatedAt: now,
      publishedAt: now,
    };

    await this.firebaseService.doc(this.COLLECTION, id).set(article);
    return article;
  }

  async findAll(category?: string, search?: string) {
    let query: FirebaseFirestore.Query = this.firebaseService
      .collection(this.COLLECTION)
      .where('status', '==', ArticleStatus.PUBLISHED);

    if (category) {
      query = query.where('category', '==', category);
    }

    query = query.orderBy('createdAt', 'desc');
    const snap = await query.get();
    let articles = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    if (search) {
      const term = search.toLowerCase();
      articles = articles.filter(
        (a: any) =>
          a.title?.toLowerCase().includes(term) ||
          a.content?.toLowerCase().includes(term) ||
          a.tags?.some((t: string) => t.toLowerCase().includes(term)),
      );
    }

    return articles;
  }

  async findById(id: string) {
    const doc = await this.firebaseService.doc(this.COLLECTION, id).get();
    if (!doc.exists) throw new NotFoundException('Knowledge article not found');

    // Increment view count
    await doc.ref.update({
      viewCount: FirebaseService.increment(1),
    });

    const data = doc.data();
    return { id: doc.id, ...data, viewCount: (data?.viewCount || 0) + 1 };
  }

  async vote(id: string, isHelpful: boolean) {
    await this.findById(id);
    const field = isHelpful ? 'helpfulCount' : 'notHelpfulCount';
    await this.firebaseService.doc(this.COLLECTION, id).update({
      [field]: FirebaseService.increment(1),
    });
    return { success: true };
  }

  async suggestArticles(queryText: string) {
    const snap = await this.firebaseService
      .collection(this.COLLECTION)
      .where('status', '==', ArticleStatus.PUBLISHED)
      .limit(30)
      .get();

    const articles = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    if (!queryText) return articles.slice(0, 5);

    const keywords = queryText
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2);

    const scored = articles.map((article: any) => {
      let score = 0;
      const titleLower = article.title?.toLowerCase() || '';
      const contentLower = article.content?.toLowerCase() || '';
      for (const kw of keywords) {
        if (titleLower.includes(kw)) score += 3;
        if (contentLower.includes(kw)) score += 1;
        if (article.tags?.some((t: string) => t.toLowerCase().includes(kw))) score += 2;
      }
      return { article, score };
    });

    return scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((s) => s.article)
      .slice(0, 5);
  }
}

