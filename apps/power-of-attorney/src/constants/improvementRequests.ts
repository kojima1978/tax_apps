export const IMPROVEMENT_APPS = ['相続税の書類管理', '委任状作成', 'その他'] as const;
export const IMPROVEMENT_APP = '委任状作成';
export const IMPROVEMENT_STATUSES = ['未対応', '確認中', '対応中', '完了', '保留'] as const;
export const MAX_IMPROVEMENT_IMAGES = 3;
export const MAX_IMPROVEMENT_LINKS = 5;
export const MAX_IMPROVEMENT_IMAGE_BYTES = 5 * 1024 * 1024;

export type ImprovementApp = typeof IMPROVEMENT_APPS[number];
export type ImprovementStatus = typeof IMPROVEMENT_STATUSES[number];
export type ImprovementRequest = {
  id: number;
  uuid: string;
  app: ImprovementApp;
  title: string;
  description: string;
  reporter: string;
  reporterId: number | null;
  status: ImprovementStatus;
  response: string;
  version: number;
  createdAt: string;
  updatedAt: string;
  images: number[];
  links: string[];
};

export type ImprovementSnapshot = Pick<ImprovementRequest, 'title' | 'description' | 'status' | 'response' | 'images'> & { links?: string[] };

export type ImprovementChange = {
  id: number;
  version: number;
  action: 'baseline' | 'create' | 'update';
  operatorId: number | null;
  operatorName: string;
  before: ImprovementSnapshot | null;
  after: ImprovementSnapshot;
  createdAt: string;
};
