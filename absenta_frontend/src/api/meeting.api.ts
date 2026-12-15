import api from '../lib/axiosInstance';

export interface MeetingSessionRecord {
  id: string;
  tenant_id: string;
  room_id: string;
  title: string;
  agenda: string | null;
  host_id: string | null;
  host_name: string | null;
  status: 'SCHEDULED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED' | string;
  scheduled_at: string | null;
  target_roles: string[];
  notulen_text: string | null;
  notify_wa: boolean;
  started_at: string;
  ended_at: string | null;
  created_at: string;
  message_count?: number;
  live_participants?: number;
}

export interface MeetingNotulenMessage {
  id: string;
  sender_id: string;
  sender_name: string;
  sender_role: string | null;
  message: string;
  created_at: string;
}

export const meetingApi = {
  listMeetings: async () => {
    const res = await api.get('/v1/communication/meetings');
    return res.data as { success: boolean; data: MeetingSessionRecord[] };
  },
  createMeeting: async (payload: {
    title: string;
    agenda?: string;
    scheduled_at?: string | null;
    target_roles?: string[];
    notify_wa?: boolean;
  }) => {
    const res = await api.post('/v1/communication/meetings', payload);
    return res.data as { success: boolean; data: MeetingSessionRecord; message?: string };
  },
  updateStatus: async (id: string, status: 'SCHEDULED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED', notulen_text?: string) => {
    const res = await api.patch(`/v1/communication/meetings/${id}/status`, { status, notulen_text });
    return res.data as { success: boolean; data: MeetingSessionRecord; message?: string };
  },
  getNotulen: async (id: string) => {
    const res = await api.get(`/v1/communication/meetings/${id}/notulen`);
    return res.data as {
      success: boolean;
      data: { session: MeetingSessionRecord; messages: MeetingNotulenMessage[] };
    };
  },
  deleteMeeting: async (id: string) => {
    const res = await api.delete(`/v1/communication/meetings/${id}`);
    return res.data as { success: boolean; message?: string };
  },
};
