import Dexie, { type EntityTable } from 'dexie';
import type { ExamSession, Station, StationSet, StoredImage } from '../types';

export class ChayTramDatabase extends Dexie {
  stationSets!: EntityTable<StationSet, 'id'>;
  stations!: EntityTable<Station, 'id'>;
  images!: EntityTable<StoredImage, 'id'>;
  examSessions!: EntityTable<ExamSession, 'id'>;

  constructor(name = 'ChayTramSimulatorDB') {
    super(name);
    this.version(1).stores({
      stationSets: 'id, order, createdAt',
      stations: 'id, setId, order, needsReview, createdAt',
      images: 'id, createdAt',
      examSessions: 'id, setId, startedAt, completedAt',
    });
  }
}

export const db = new ChayTramDatabase();
