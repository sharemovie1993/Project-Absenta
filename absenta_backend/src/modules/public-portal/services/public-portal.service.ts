import { invalidatePublicTenantCache } from './sub/public-portal-cache.helper';
import { publicPortalProfileService } from './sub/public-portal-profile.service';
import { publicPortalAcademicService } from './sub/public-portal-academic.service';
import { publicPortalHubinService } from './sub/public-portal-hubin.service';
import { publicPortalEcosystemService } from './sub/public-portal-ecosystem.service';
import { publicPortalInteractiveService } from './sub/public-portal-interactive.service';
import { publicPortalCmsService } from './sub/public-portal-cms.service';
import { publicPortalSocialService } from './sub/public-portal-social.service';
import { publicPortalJurusanService } from './sub/public-portal-jurusan.service';
import { publicPortalEskulService } from './sub/public-portal-eskul.service';

/**
 * Facade tipis untuk Portal Web Sekolah Publik (kompatibel 100% dengan seluruh controller).
 * Seluruh logika domain terisolasi secara modular di `./sub/*` dan `./insight/*`.
 */
export class PublicPortalService {
  public invalidateTenantCache(tenantId: string) {
    return invalidatePublicTenantCache(tenantId);
  }

  public resolveTenant(identifier: string) {
    return publicPortalProfileService.resolveTenant(identifier);
  }

  public getSchoolProfile(tenantId: string) {
    return publicPortalProfileService.getSchoolProfile(tenantId);
  }

  public getLivePulse(tenantId: string) {
    return publicPortalProfileService.getLivePulse(tenantId);
  }

  public getCalendarAndEkskul(tenantId: string) {
    return publicPortalAcademicService.getCalendarAndEkskul(tenantId);
  }

  public getStaffDirectory(tenantId: string, query?: { jenis_ptk?: string; search?: string }) {
    return publicPortalAcademicService.getStaffDirectory(tenantId, query);
  }

  public getPrograms(tenantId: string) {
    return publicPortalAcademicService.getPrograms(tenantId);
  }

  public getJurusanDetail(tenantId: string, jurusanKey: string) {
    return publicPortalJurusanService.getJurusanDetail(tenantId, jurusanKey);
  }

  public getEskulDetail(tenantId: string, eskulKey: string, options?: { range?: string; month?: string }) {
    return publicPortalEskulService.getEskulDetail(tenantId, eskulKey, options);
  }

  public getAchievements(tenantId: string, limit = 12) {
    return publicPortalAcademicService.getAchievements(tenantId, limit);
  }

  public getCurriculumAndP5(tenantId: string) {
    return publicPortalAcademicService.getCurriculumAndP5(tenantId);
  }

  public getPublicClassSchedule(tenantId: string, kelasId?: string) {
    return publicPortalAcademicService.getPublicClassSchedule(tenantId, kelasId);
  }

  public getHubinData(tenantId: string) {
    return publicPortalHubinService.getHubinData(tenantId);
  }

  public getFacilities(tenantId: string) {
    return publicPortalHubinService.getFacilities(tenantId);
  }

  public getPublicDocuments(tenantId: string) {
    return publicPortalEcosystemService.getPublicDocuments(tenantId);
  }

  public getWave4Ecosystem(tenantId: string) {
    return publicPortalEcosystemService.getWave4Ecosystem(tenantId);
  }

  public checkGraduationStatus(tenantId: string, queryNumber: string) {
    return publicPortalInteractiveService.checkGraduationStatus(tenantId, queryNumber);
  }

  public submitGuestBook(
    tenantId: string,
    payload: Parameters<typeof publicPortalInteractiveService.submitGuestBook>[1]
  ) {
    return publicPortalInteractiveService.submitGuestBook(tenantId, payload);
  }

  public submitPublicAspirasi(
    tenantId: string,
    payload: Parameters<typeof publicPortalInteractiveService.submitPublicAspirasi>[1]
  ) {
    return publicPortalInteractiveService.submitPublicAspirasi(tenantId, payload);
  }

  public trackServiceTicket(tenantId: string, code: string) {
    return publicPortalInteractiveService.trackServiceTicket(tenantId, code);
  }

  public verifyDocument(tenantId: string, docType: string, code: string) {
    return publicPortalInteractiveService.verifyDocument(tenantId, docType, code);
  }

  public getArticles(
    tenantId: string,
    params: { category?: string; source_division?: string; page?: number; limit?: number; search?: string }
  ) {
    return publicPortalCmsService.getArticles(tenantId, params);
  }

  public getManageArticles(
    tenantId: string,
    params: Parameters<typeof publicPortalCmsService.getManageArticles>[1],
    actor: Parameters<typeof publicPortalCmsService.getManageArticles>[2]
  ) {
    return publicPortalCmsService.getManageArticles(tenantId, params, actor);
  }

  public getArticleBySlug(tenantId: string, slug: string) {
    return publicPortalCmsService.getArticleBySlug(tenantId, slug);
  }

  public saveWebConfig(tenantId: string, payload: Record<string, unknown>) {
    return publicPortalCmsService.saveWebConfig(tenantId, payload);
  }

  public createArticle(
    tenantId: string,
    payload: any,
    actor?: Parameters<typeof publicPortalCmsService.createArticle>[2]
  ) {
    return publicPortalCmsService.createArticle(tenantId, payload, actor);
  }

  public updateArticle(
    tenantId: string,
    id: string,
    payload: any,
    actor?: Parameters<typeof publicPortalCmsService.updateArticle>[3]
  ) {
    return publicPortalCmsService.updateArticle(tenantId, id, payload, actor);
  }

  public submitArticleForReview(
    tenantId: string,
    id: string,
    actor: Parameters<typeof publicPortalCmsService.submitArticleForReview>[2]
  ) {
    return publicPortalCmsService.submitArticleForReview(tenantId, id, actor);
  }

  public reviewArticle(
    tenantId: string,
    id: string,
    action: 'APPROVE' | 'REJECT',
    rejectionNote: string | undefined,
    actor: Parameters<typeof publicPortalCmsService.reviewArticle>[4]
  ) {
    return publicPortalCmsService.reviewArticle(tenantId, id, action, rejectionNote, actor);
  }

  public deleteArticle(
    tenantId: string,
    id: string,
    actor?: Parameters<typeof publicPortalCmsService.deleteArticle>[2]
  ) {
    return publicPortalCmsService.deleteArticle(tenantId, id, actor);
  }

  public getSocialConfig(tenantId: string) {
    return publicPortalSocialService.getSocialConfig(tenantId);
  }

  public saveSocialConfig(
    tenantId: string,
    payload: Parameters<typeof publicPortalSocialService.saveSocialConfig>[1]
  ) {
    return publicPortalSocialService.saveSocialConfig(tenantId, payload);
  }

  public testSocialConnection(tenantId: string) {
    return publicPortalSocialService.testConnection(tenantId);
  }

  public publishArticleToSocialMedia(
    tenantId: string,
    articleId: string,
    options?: Parameters<typeof publicPortalSocialService.publishArticleToSocialMedia>[2]
  ) {
    return publicPortalSocialService.publishArticleToSocialMedia(tenantId, articleId, options);
  }
}

export const publicPortalService = new PublicPortalService();
