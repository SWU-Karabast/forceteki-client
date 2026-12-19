import {
    IFindUserResponse, IModActionResponse,
    ICosmeticEntity, IServerSettings, IServerRolesResponse,
    FeatureFlagUpdate, IFeatureFlagState,
    IPlayerReportDetailResponse, IPlayerReportListQuery, IPlayerReportListResponse, IPlayerReportUpdateResponse,
    ISameUsernameSummary, PlayerReportStatusUpdate
} from '../_components/_sharedcomponents/Preferences/Preferences.types';
import { FeatureFlag, ServerRole } from '../_constants/constants';


/** An error answer from the game node: its message, and the HTTP status it came with. */
export class ServerApiError extends Error {
    constructor(message: string, public readonly status: number) {
        super(message);
        this.name = 'ServerApiError';
    }
}

/**
 * Static helper class for communicating with the forceteki server API
 */
export class ServerApiService {
    private static baseUrl: string | undefined = process.env.NEXT_PUBLIC_ROOT_URL;

    /**
     * Wrapper for fetch requests with error handling
     */
    private static async fetchWithErrorHandling<T>(url: string, options?: RequestInit): Promise<T> {
        try {
            const response = await fetch(url, {
                ...options,
                credentials: 'include', // Include cookies in cross-origin requests
                headers: {
                    // only on a request with a body: on a GET it describes nothing, and it makes the browser send a
                    // preflight request before every cross-origin one
                    ...(options?.body ? { 'Content-Type': 'application/json' } : {}),
                    ...options?.headers,
                },
            });

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                // the game node words most refusals as `message`, and some as `error`
                throw new ServerApiError(errorData.error || errorData.message || `HTTP ${response.status}: ${response.statusText}`, response.status);
            }

            return await response.json();
        } catch (error) {
            console.error(`ServerApiService error for ${url}:`, error);
            throw error;
        }
    }

    /**
     * Makes the account for the current sign-in session if it does not have one yet. Safe to call for a
     * session that already has an account.
     */
    public static async createUserAsync(): Promise<{ id: string; username: string }> {
        const response = await this.fetchWithErrorHandling<{
            success: boolean;
            user: { id: string; username: string };
        }>(`${this.baseUrl}/api/create-user`, { method: 'POST', body: JSON.stringify({}) });

        return response.user;
    }

    // Cosmetics API methods
    public static async getCosmeticsAsync(): Promise<{ cosmetics: ICosmeticEntity[], isContributor: boolean }> {
        const response = await this.fetchWithErrorHandling<{
            success: boolean;
            cosmetics: ICosmeticEntity[];
            count: number;
            isContributor: boolean;
        }>(`${this.baseUrl}/api/cosmetics`);

        return {
            cosmetics: response.cosmetics,
            isContributor: response.isContributor
        };
    }

    public static async saveCosmeticAsync(cosmetic: ICosmeticEntity, cookies?: string): Promise<ICosmeticEntity> {
        const response = await this.fetchWithErrorHandling<{
            success: boolean;
            message: string;
            cosmetic: ICosmeticEntity;
        }>(`${this.baseUrl}/api/cosmetics`, {
            method: 'POST',
            headers: {
                ...(cookies && { Cookie: cookies }),
            },
            body: JSON.stringify({ cosmetic }),
        });

        return response.cosmetic;
    }

    public static async deleteCosmeticAsync(cosmeticId: string, cookies?: string): Promise<{ success: boolean; message: string }> {
        return await this.fetchWithErrorHandling<{
            success: boolean;
            message: string;
        }>(`${this.baseUrl}/api/cosmetics/${cosmeticId}`, {
            method: 'DELETE',
            headers: {
                ...(cookies && { Cookie: cookies }),
            },
        });
    }

    // Additional cleanup methods for admin operations
    public static async clearAllCosmeticsAsync(cookies?: string): Promise<{ deletedCount: number }> {
        const response = await this.fetchWithErrorHandling<{
            success: boolean;
            deletedCount: number;
        }>(`${this.baseUrl}/api/cosmetics`, {
            method: 'DELETE',
            headers: {
                ...(cookies && { Cookie: cookies }),
            },
        });

        return { deletedCount: response.deletedCount };
    }

    public static async resetCosmeticsToDefaultAsync(cookies?: string): Promise<{ message: string; deletedCount: number }> {
        const response = await this.fetchWithErrorHandling<{
            success: boolean;
            message: string;
            deletedCount: number;
        }>(`${this.baseUrl}/api/cosmetics-reset`, {
            method: 'POST',
            headers: {
                ...(cookies && { Cookie: cookies }),
            },
        });

        return { message: response.message, deletedCount: response.deletedCount };
    }

    // Admin user management methods
    public static async userIsAdminAsync(cookies?: string): Promise<boolean> {
        const response = await this.fetchWithErrorHandling<{
            success: boolean;
        }>(`${this.baseUrl}/api/user-is-admin`, {
            method: 'GET',
            headers: {
                ...(cookies && { Cookie: cookies }),
            },
        });

        return response.success;
    }

    public static async userIsDevAsync(cookies?: string): Promise<boolean> {
        const response = await this.fetchWithErrorHandling<{
            success: boolean;
        }>(`${this.baseUrl}/api/user-is-developer`, {
            method: 'GET',
            headers: {
                ...(cookies && { Cookie: cookies }),
            },
        });

        return response.success;
    }

    public static async userIsModAsync(cookies?: string): Promise<boolean> {
        const response = await this.fetchWithErrorHandling<{
            success: boolean;
        }>(`${this.baseUrl}/api/user-is-moderator`, {
            method: 'GET',
            headers: {
                ...(cookies && { Cookie: cookies }),
            },
        });

        return response.success;
    }

    public static async findUserAsync(searchQuery: string): Promise<IFindUserResponse> {
        return await this.fetchWithErrorHandling<IFindUserResponse>(
            `${this.baseUrl}/api/mod/find-user`,
            {
                method: 'POST',
                body: JSON.stringify({ searchQuery }),
            }
        );
    }

    public static async submitModActionAsync(
        playerId: string,
        actionType: string,
        note: string,
        durationDays?: number,
        options?: { newUsername?: string; reportId?: string },
    ): Promise<{ success: boolean; message: string; }> {
        return await this.fetchWithErrorHandling<{
            success: boolean;
            message: string;
        }>(
            `${this.baseUrl}/api/mod/submit-action`,
            {
                method: 'POST',
                body: JSON.stringify({ playerId, actionType, note, durationDays, ...options }),
            }
        );
    }

    public static async cancelModActionAsync(
        playerId: string,
        modActionId: string,
    ): Promise<{ success: boolean; message: string }> {
        return await this.fetchWithErrorHandling<{
            success: boolean;
            message: string;
        }>(
            `${this.baseUrl}/api/mod/cancel-action`,
            {
                method: 'POST',
                body: JSON.stringify({ playerId, modActionId }),
            }
        );
    }

    public static async getModActionsForPlayerAsync(
        playerId: string,
    ): Promise<IFindUserResponse> {
        return await this.fetchWithErrorHandling<IFindUserResponse>(
            `${this.baseUrl}/api/mod/find-user`,
            {
                method: 'POST',
                body: JSON.stringify({ searchQuery: playerId }),
            }
        );
    }

    // Player report API methods
    public static async listPlayerReportsAsync(query: IPlayerReportListQuery): Promise<IPlayerReportListResponse> {
        const params = new URLSearchParams({ limit: String(query.limit) });
        for (const key of ['status', 'search', 'offense', 'sort', 'cursor'] as const) {
            if (query[key]) {
                params.set(key, query[key]);
            }
        }
        return await this.fetchWithErrorHandling<IPlayerReportListResponse>(`${this.baseUrl}/api/mod/reports?${params.toString()}`);
    }

    public static async getOpenPlayerReportCountAsync(): Promise<number> {
        const result = await this.fetchWithErrorHandling<{ success: boolean; openCount: number }>(
            `${this.baseUrl}/api/mod/reports/open-count`
        );
        return result.openCount;
    }

    public static async getPlayerReportAsync(reportId: string): Promise<IPlayerReportDetailResponse> {
        return await this.fetchWithErrorHandling<IPlayerReportDetailResponse>(
            `${this.baseUrl}/api/mod/reports/${encodeURIComponent(reportId)}`
        );
    }

    /** Other accounts with the player's current username; the server looks them up on each call */
    public static async getSameUsernameAccountsAsync(playerId: string): Promise<ISameUsernameSummary> {
        const { total, accounts } = await this.fetchWithErrorHandling<{ success: boolean } & ISameUsernameSummary>(
            `${this.baseUrl}/api/mod/players/${encodeURIComponent(playerId)}/same-username`
        );
        return { total, accounts };
    }

    /** Closes the report with an outcome, or opens it again */
    public static async updatePlayerReportStatusAsync(reportId: string, update: PlayerReportStatusUpdate): Promise<IPlayerReportUpdateResponse> {
        return await this.fetchWithErrorHandling<IPlayerReportUpdateResponse>(
            `${this.baseUrl}/api/mod/reports/${encodeURIComponent(reportId)}`,
            {
                method: 'PUT',
                body: JSON.stringify(update),
            }
        );
    }

    // Server settings API methods
    public static async getServerSettingsAsync(): Promise<IServerSettings> {
        return await this.fetchWithErrorHandling<IServerSettings>(
            `${this.baseUrl}/api/server-settings`,
            { method: 'GET' }
        );
    }

    public static async setServerSettingsAsync(
        updates: { gamesEnabled?: boolean; maintenanceMessage?: string },
    ): Promise<{ success: boolean; settings: IServerSettings }> {
        return await this.fetchWithErrorHandling<{
            success: boolean;
            settings: IServerSettings;
        }>(
            `${this.baseUrl}/api/mod/server-settings`,
            {
                method: 'POST',
                body: JSON.stringify(updates),
            }
        );
    }

    // Server role API methods (admin only)
    public static async getServerRolesAsync(): Promise<IServerRolesResponse> {
        return await this.fetchWithErrorHandling<IServerRolesResponse>(
            `${this.baseUrl}/api/mod/server-roles`,
            { method: 'GET' }
        );
    }

    /** Grants a role to a user, or takes it away; answers with the roles as they now stand. */
    public static async setServerRoleAsync(userId: string, role: ServerRole, granted: boolean): Promise<IServerRolesResponse> {
        return await this.fetchWithErrorHandling<IServerRolesResponse>(
            `${this.baseUrl}/api/mod/server-roles`,
            {
                method: 'POST',
                body: JSON.stringify({ userId, role, granted }),
            }
        );
    }

    // Feature flag API methods (admin only)
    public static async getFeatureFlagsAsync(): Promise<IFeatureFlagState[]> {
        const response = await this.fetchWithErrorHandling<{ success: boolean; flags: IFeatureFlagState[] }>(
            `${this.baseUrl}/api/mod/feature-flags`,
            { method: 'GET' }
        );
        return response.flags;
    }

    /** Changes who a flag is on for; answers with the flag as it now stands. */
    public static async updateFeatureFlagAsync(flag: FeatureFlag, updates: FeatureFlagUpdate): Promise<IFeatureFlagState> {
        const response = await this.fetchWithErrorHandling<{ success: boolean; flag: IFeatureFlagState }>(
            `${this.baseUrl}/api/mod/feature-flags/${encodeURIComponent(flag)}`,
            {
                method: 'POST',
                body: JSON.stringify(updates),
            }
        );
        return response.flag;
    }
}
