"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, App, Button, Checkbox, Input, InputNumber, Modal, Select, Space, Tooltip } from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  AlertTriangle,
  Lock,
  RefreshCw,
  Scale,
  ShieldAlert,
  SlidersHorizontal,
  Snowflake,
  Unlock,
} from "lucide-react";
import {
  AdminDataTable,
  AdminFilterBar,
  AdminPageHeader,
} from "@/components/admin/AdminDataPrimitives";
import { AdminStatusBadge } from "@/components/admin/AdminStatusBadge";
import { getWalletStatusMeta } from "@/components/wallet/walletFormatters";
import { ApiError } from "@/services/apiClient";
import { walletService } from "@/services/walletService";
import { SortOrder, WalletSortBy } from "@/types/common";
import type { AdminWalletDetailDto, WalletStatus } from "@/types/wallet";

const formatVnd = (value: number) =>
  new Intl.NumberFormat("vi-VN", {
    style: "currency",
    currency: "VND",
    maximumFractionDigits: 0,
  }).format(value || 0);

const formatDate = (iso?: string) => {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

type LockDialogState = {
  wallet: AdminWalletDetailDto;
  lock: boolean;
} | null;

type FreezeDialogState = {
  wallet: AdminWalletDetailDto;
  freeze: boolean;
} | null;

type AdjustDialogState = AdminWalletDetailDto | null;

export function AdminWalletsTab() {
  const router = useRouter();
  const { message } = App.useApp();

  const [wallets, setWallets] = useState<AdminWalletDetailDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filters & Pagination
  const [keyword, setKeyword] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [walletStatusFilter, setWalletStatusFilter] = useState<WalletStatus | "">("");
  const [minBalance, setMinBalance] = useState<number | null>(null);
  const [maxBalance, setMaxBalance] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<WalletSortBy>(WalletSortBy.CreatedDate);
  const [pageIndex, setPageIndex] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  // Lock / Unlock modal state
  const [lockDialog, setLockDialog] = useState<LockDialogState>(null);
  const [lockReason, setLockReason] = useState("");
  const [alsoLockUserAccount, setAlsoLockUserAccount] = useState(false);
  const [alsoUnlockUserAccount, setAlsoUnlockUserAccount] = useState(true);
  const [lockSubmitting, setLockSubmitting] = useState(false);
  const [lockError, setLockError] = useState("");

  // Freeze / Unfreeze modal state
  const [freezeDialog, setFreezeDialog] = useState<FreezeDialogState>(null);
  const [freezeSubmitting, setFreezeSubmitting] = useState(false);

  // Adjust balance modal state
  const [adjustDialog, setAdjustDialog] = useState<AdjustDialogState>(null);
  const [adjustAmount, setAdjustAmount] = useState<number | null>(null);
  const [adjustReason, setAdjustReason] = useState("");
  const [adjustSubmitting, setAdjustSubmitting] = useState(false);
  const [adjustError, setAdjustError] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedKeyword(keyword.trim());
      setPageIndex(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [keyword]);

  const fetchWallets = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await walletService.adminGetWallets({
        keyword: debouncedKeyword || undefined,
        walletStatus: walletStatusFilter || undefined,
        minBalance: minBalance ?? undefined,
        maxBalance: maxBalance ?? undefined,
        sortBy,
        sortOrder: SortOrder.Desc,
        pageIndex,
        pageSize,
      });
      setWallets(res.items || []);
      setTotalCount(res.totalCount || 0);
    } catch (err) {
      setWallets([]);
      setTotalCount(0);
      setError(err instanceof Error ? err.message : "Không thể tải danh sách ví người dùng.");
    } finally {
      setLoading(false);
    }
  }, [debouncedKeyword, walletStatusFilter, minBalance, maxBalance, sortBy, pageIndex, pageSize]);

  useEffect(() => {
    void fetchWallets();
  }, [fetchWallets]);

  useEffect(() => {
    const onWalletsUpdated = () => {
      void fetchWallets();
    };
    window.addEventListener("trustsim_admin_wallets_updated", onWalletsUpdated);
    return () => window.removeEventListener("trustsim_admin_wallets_updated", onWalletsUpdated);
  }, [fetchWallets]);

  const openLockDialog = (wallet: AdminWalletDetailDto, lock: boolean) => {
    setLockDialog({ wallet, lock });
    setLockReason("");
    setAlsoLockUserAccount(false);
    setAlsoUnlockUserAccount(true);
    setLockError("");
  };

  const handleConfirmLockOrUnlock = async () => {
    if (!lockDialog) return;
    const trimmedReason = lockReason.trim();
    if (trimmedReason.length < 5) {
      setLockError("Lý do phải có ít nhất 5 ký tự.");
      return;
    }
    if (trimmedReason.length > 500) {
      setLockError("Lý do không được vượt quá 500 ký tự.");
      return;
    }

    setLockSubmitting(true);
    setLockError("");
    try {
      const res = await walletService.adminLockOrUnlockWallet(lockDialog.wallet.id, {
        lock: lockDialog.lock,
        reason: trimmedReason,
        alsoLockUserAccount: lockDialog.lock ? alsoLockUserAccount : false,
        alsoUnlockUserAccount: !lockDialog.lock ? alsoUnlockUserAccount : true,
      });
      void message.success(
        res.message ||
          (lockDialog.lock
            ? "Đã khóa toàn phần ví người dùng thành công."
            : "Đã mở khóa ví người dùng thành công.")
      );
      setLockDialog(null);
      // Bắt buộc tải lại GET /api/Wallets/admin để cập nhật đúng trạng thái (FROZEN hoặc ACTIVE)
      await fetchWallets();
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Không thể cập nhật trạng thái khóa ví.";
      setLockError(msg);
      if (err instanceof ApiError && err.status === 400 && msg.includes("không ở trạng thái")) {
        void fetchWallets();
      }
    } finally {
      setLockSubmitting(false);
    }
  };

  const handleConfirmFreeze = async () => {
    if (!freezeDialog) return;
    setFreezeSubmitting(true);
    try {
      const res = await walletService.adminFreezeWallet(
        freezeDialog.wallet.id,
        freezeDialog.freeze
      );
      void message.success(
        res.message ||
          (freezeDialog.freeze
            ? "Đã đóng băng ví người dùng thành công."
            : "Đã mở đóng băng ví người dùng thành công.")
      );
      setFreezeDialog(null);
      await fetchWallets();
    } catch (err) {
      void message.error(
        err instanceof Error ? err.message : "Không thể cập nhật trạng thái đóng băng ví."
      );
      void fetchWallets();
    } finally {
      setFreezeSubmitting(false);
    }
  };

  const openAdjustDialog = (wallet: AdminWalletDetailDto) => {
    setAdjustDialog(wallet);
    setAdjustAmount(null);
    setAdjustReason("");
    setAdjustError("");
  };

  const handleConfirmAdjust = async () => {
    if (!adjustDialog) return;
    if (!adjustAmount || adjustAmount === 0) {
      setAdjustError("Số tiền điều chỉnh phải khác 0 VNĐ.");
      return;
    }
    const trimmedReason = adjustReason.trim();
    if (trimmedReason.length < 5) {
      setAdjustError("Vui lòng nhập lý do điều chỉnh ít nhất 5 ký tự.");
      return;
    }

    setAdjustSubmitting(true);
    setAdjustError("");
    try {
      const res = await walletService.adminAdjustBalance(
        adjustDialog.id,
        adjustAmount,
        trimmedReason
      );
      void message.success(res.message || "Điều chỉnh số dư ví thành công.");
      setAdjustDialog(null);
      await fetchWallets();
    } catch (err) {
      setAdjustError(err instanceof Error ? err.message : "Không thể điều chỉnh số dư ví.");
    } finally {
      setAdjustSubmitting(false);
    }
  };

  const pageStats = useMemo(() => {
    return wallets.reduce(
      (acc, w) => {
        if (w.walletStatus === "LOCKED") acc.locked += 1;
        else if (w.walletStatus === "FROZEN") acc.frozen += 1;
        else acc.active += 1;
        acc.totalBalance += Number(w.availableBalance || 0) + Number(w.lockedBalance || 0);
        return acc;
      },
      { active: 0, frozen: 0, locked: 0, totalBalance: 0 }
    );
  }, [wallets]);

  const columns = useMemo<ColumnsType<AdminWalletDetailDto>>(
    () => [
      {
        title: "Chủ ví",
        key: "owner",
        width: 240,
        render: (_, w) => (
          <div className="min-w-0">
            <div className="truncate text-xs font-bold text-[#001743]">
              {w.fullName || w.userName}
            </div>
            <div className="truncate text-[11px] text-slate-500">
              @{w.userName} · {w.email}
            </div>
          </div>
        ),
      },
      {
        title: "Mã ví",
        dataIndex: "id",
        key: "id",
        width: 150,
        render: (id: string) => (
          <Tooltip title={id}>
            <span className="font-mono text-[11px] text-slate-500">
              {id.slice(0, 8)}…{id.slice(-4)}
            </span>
          </Tooltip>
        ),
      },
      {
        title: "Số dư khả dụng",
        dataIndex: "availableBalance",
        key: "availableBalance",
        align: "right",
        width: 155,
        render: (val: number) => (
          <span className="font-mono text-xs font-bold text-[#001743] tabular-nums">
            {formatVnd(val)}
          </span>
        ),
      },
      {
        title: "Giữ cọc / Khóa",
        dataIndex: "lockedBalance",
        key: "lockedBalance",
        align: "right",
        width: 145,
        render: (val: number) => (
          <span className="font-mono text-xs font-semibold text-amber-700 tabular-nums">
            {formatVnd(val)}
          </span>
        ),
      },
      {
        title: "Trạng thái ví",
        dataIndex: "walletStatus",
        key: "walletStatus",
        align: "center",
        width: 210,
        render: (status: WalletStatus, w) => {
          const meta = getWalletStatusMeta(status);
          const isFrozenStatus = status === "FROZEN";
          const isAdminFrozen = isFrozenStatus && Boolean(w.isAdminFrozen);
          const badgeLabel = isFrozenStatus
            ? isAdminFrozen
              ? "Đóng băng (Admin)"
              : "Đóng băng (Đấu giá)"
            : meta.label;
          const badgeTone = isFrozenStatus
            ? isAdminFrozen
              ? "danger"
              : "warning"
            : meta.adminTone;

          return (
            <Tooltip title={w.frozenReason || meta.bannerText || meta.label}>
              <div className="inline-flex flex-col items-center gap-0.5">
                <AdminStatusBadge status={status} label={badgeLabel} tone={badgeTone} />
                {isFrozenStatus && w.frozenReason && (
                  <span className="max-w-[190px] truncate text-[10px] text-slate-500">
                    {isAdminFrozen ? "[ADMIN_FREEZE]" : w.frozenReason}
                  </span>
                )}
              </div>
            </Tooltip>
          );
        },
      },
      {
        title: "Ngày tạo",
        dataIndex: "createdDate",
        key: "createdDate",
        width: 145,
        render: (val: string) => (
          <span className="whitespace-nowrap text-[11px] text-slate-500">
            {formatDate(val)}
          </span>
        ),
      },
      {
        title: "Thao tác",
        key: "actions",
        fixed: "right",
        align: "right",
        width: 280,
        render: (_, w) => {
          const isLocked = w.walletStatus === "LOCKED";
          const isAdminFrozen = w.walletStatus === "FROZEN" && Boolean(w.isAdminFrozen);

          return (
            <Space size={6} wrap>
              {!isLocked && (
                <Button
                  size="small"
                  danger={!isAdminFrozen && w.walletStatus === "FROZEN"}
                  icon={<Snowflake size={13} />}
                  onClick={() => setFreezeDialog({ wallet: w, freeze: !isAdminFrozen })}
                >
                  {isAdminFrozen ? "Mở đóng băng" : "Đóng băng"}
                </Button>
              )}

              {isLocked ? (
                <Button
                  size="small"
                  type="primary"
                  icon={<Unlock size={13} />}
                  onClick={() => openLockDialog(w, false)}
                >
                  Mở khóa (Unlock)
                </Button>
              ) : (
                <Button
                  size="small"
                  danger
                  icon={<Lock size={13} />}
                  onClick={() => openLockDialog(w, true)}
                >
                  Khóa toàn phần
                </Button>
              )}

              <Tooltip title="Điều chỉnh số dư thủ công (TK 5010)">
                <Button
                  size="small"
                  icon={<SlidersHorizontal size={13} />}
                  onClick={() => openAdjustDialog(w)}
                >
                  Điều chỉnh
                </Button>
              </Tooltip>
            </Space>
          );
        },
      },
    ],
    []
  );

  const isBalanceMismatchError =
    lockError.includes("lệch") || lockError.includes("Sổ cái kép");

  return (
    <div className="admin-tab admin-tab-wallets space-y-4">
      <AdminPageHeader
        title="Quản lý ví & phong tỏa tài chính"
        description="Giám sát trạng thái ví (ACTIVE / FROZEN / LOCKED), khóa toàn phần khi nghi ngờ gian lận và mở khóa sau đối soát sổ cái."
        badge={`${totalCount} ví`}
        actions={
          <Button
            icon={<RefreshCw size={14} />}
            loading={loading}
            onClick={() => void fetchWallets()}
          >
            Làm mới
          </Button>
        }
      />

      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[#e4e7ec] bg-[#e4e7ec] lg:grid-cols-4">
        <div className="bg-white px-4 py-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Ví hoạt động (trang này)
          </p>
          <p className="mt-1 font-mono text-base font-bold text-emerald-700 tabular-nums">
            {pageStats.active}
          </p>
        </div>
        <div className="bg-white px-4 py-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Đang giữ cọc FROZEN (trang này)
          </p>
          <p className="mt-1 font-mono text-base font-bold text-amber-700 tabular-nums">
            {pageStats.frozen}
          </p>
        </div>
        <div className="bg-white px-4 py-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Bị khóa toàn phần LOCKED (trang này)
          </p>
          <p className="mt-1 font-mono text-base font-bold text-rose-700 tabular-nums">
            {pageStats.locked}
          </p>
        </div>
        <div className="bg-white px-4 py-3.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Tổng số dư ví (trang này)
          </p>
          <p className="mt-1 font-mono text-base font-bold text-[#001743] tabular-nums">
            {formatVnd(pageStats.totalBalance)}
          </p>
        </div>
      </section>

      <AdminFilterBar>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-12">
          <label className="admin-filter-field sm:col-span-2 xl:col-span-4">
            <span>Tìm kiếm chủ ví</span>
            <Input.Search
              allowClear
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onSearch={(val) => {
                setDebouncedKeyword(val.trim());
                setPageIndex(1);
              }}
              placeholder="Tên, username hoặc email…"
            />
          </label>
          <label className="admin-filter-field xl:col-span-2">
            <span>Trạng thái ví</span>
            <Select
              allowClear
              value={walletStatusFilter || undefined}
              placeholder="Tất cả trạng thái"
              onChange={(val) => {
                setWalletStatusFilter((val || "") as WalletStatus | "");
                setPageIndex(1);
              }}
              options={[
                { value: "ACTIVE", label: "Hoạt động (ACTIVE)" },
                { value: "FROZEN", label: "Giữ cọc (FROZEN)" },
                { value: "LOCKED", label: "Khóa toàn phần (LOCKED)" },
              ]}
            />
          </label>
          <label className="admin-filter-field xl:col-span-2">
            <span>Khả dụng từ</span>
            <InputNumber
              min={0}
              value={minBalance}
              onChange={(val) => {
                setMinBalance(val);
                setPageIndex(1);
              }}
              controls={false}
              className="w-full"
              placeholder="0"
            />
          </label>
          <label className="admin-filter-field xl:col-span-2">
            <span>Khả dụng đến</span>
            <InputNumber
              min={0}
              value={maxBalance}
              onChange={(val) => {
                setMaxBalance(val);
                setPageIndex(1);
              }}
              controls={false}
              className="w-full"
              placeholder="Không giới hạn"
            />
          </label>
          <label className="admin-filter-field xl:col-span-2">
            <span>Sắp xếp</span>
            <Select
              value={sortBy}
              onChange={(val) => {
                setSortBy(val);
                setPageIndex(1);
              }}
              options={[
                { value: WalletSortBy.CreatedDate, label: "Mới tạo" },
                { value: WalletSortBy.AvailableBalance, label: "Số dư khả dụng" },
                { value: WalletSortBy.LockedBalance, label: "Số dư giữ cọc" },
                { value: WalletSortBy.Status, label: "Trạng thái ví" },
                { value: WalletSortBy.UserName, label: "Username" },
              ]}
            />
          </label>
        </div>
      </AdminFilterBar>

      {error && (
        <Alert
          type="error"
          showIcon
          message={error}
          action={
            <Button size="small" danger onClick={() => void fetchWallets()}>
              Thử lại
            </Button>
          }
        />
      )}

      <AdminDataTable<AdminWalletDetailDto>
        rowKey="id"
        loading={loading}
        columns={columns}
        dataSource={wallets}
        rowClassName={(w) =>
          w.walletStatus === "LOCKED"
            ? "admin-row-danger"
            : w.walletStatus === "FROZEN"
              ? "admin-row-warning"
              : ""
        }
        pagination={{
          current: pageIndex,
          pageSize,
          total: totalCount,
          pageSizeOptions: [15, 30, 50],
          onChange: (page, size) => {
            setPageIndex(size !== pageSize ? 1 : page);
            setPageSize(size);
          },
        }}
      />

      {/* Modal Khóa toàn phần / Mở khóa ví (PATCH /api/Wallets/admin/{id}/lock) */}
      <Modal
        open={Boolean(lockDialog)}
        onCancel={() => !lockSubmitting && setLockDialog(null)}
        title={
          <span className="flex items-center gap-2 text-sm font-bold text-[#001743]">
            {lockDialog?.lock ? (
              <ShieldAlert size={16} className="text-rose-600" />
            ) : (
              <Unlock size={16} className="text-emerald-600" />
            )}
            <span>
              {lockDialog?.lock
                ? "Khóa toàn phần ví người dùng (LOCKED)"
                : "Mở khóa ví người dùng"}
            </span>
          </span>
        }
        footer={[
          <Button
            key="cancel"
            disabled={lockSubmitting}
            onClick={() => setLockDialog(null)}
          >
            Hủy
          </Button>,
          <Button
            key="submit"
            type="primary"
            danger={Boolean(lockDialog?.lock)}
            loading={lockSubmitting}
            onClick={() => void handleConfirmLockOrUnlock()}
          >
            {lockDialog?.lock ? "Xác nhận khóa toàn phần" : "Xác nhận mở khóa"}
          </Button>,
        ]}
      >
        {lockDialog && (
          <div className="space-y-3.5 pt-2 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="font-bold text-[#001743]">
                {lockDialog.wallet.fullName || lockDialog.wallet.userName} (@{lockDialog.wallet.userName})
              </div>
              <div className="mt-1 text-slate-500">
                Khả dụng: <strong>{formatVnd(lockDialog.wallet.availableBalance)}</strong> · Giữ cọc:{" "}
                <strong>{formatVnd(lockDialog.wallet.lockedBalance)}</strong>
              </div>
            </div>

            {lockDialog.lock ? (
              <Alert
                type="warning"
                showIcon
                message="Chặn toàn bộ Nạp tiền, Rút tiền, Đặt cọc và Đặt giá"
                description="Ví chuyển sang trạng thái LOCKED cho đến khi quản trị viên kiểm toán và mở khóa lại. Nếu chọn vô hiệu hóa tài khoản, toàn bộ JWT/RefreshToken cũ sẽ bị thu hồi vĩnh viễn qua SecurityStamp."
              />
            ) : (
              <Alert
                type="info"
                showIcon
                message="Kiểm tra đối soát tự động khi mở khóa"
                description="Hệ thống chỉ cho phép mở khóa khi số dư ví khớp 100% với Sổ cái kép. Nếu người dùng đang ở phiên đấu giá mua (ACTIVE hoặc chờ thanh toán PENDING_PAYMENT), ví sẽ tự động khôi phục về FROZEN."
              />
            )}

            <div>
              <div className="mb-1 flex items-center justify-between font-semibold text-slate-700">
                <span>Lý do {lockDialog.lock ? "khóa ví" : "mở khóa"} (bắt buộc)</span>
                <span className="font-mono text-[11px] text-slate-400">
                  {lockReason.trim().length}/500
                </span>
              </div>
              <Input.TextArea
                rows={3}
                maxLength={500}
                value={lockReason}
                onChange={(e) => {
                  setLockReason(e.target.value);
                  if (lockError) setLockError("");
                }}
                placeholder={
                  lockDialog.lock
                    ? "Ví dụ: Phát hiện giao dịch bất thường cần kiểm toán…"
                    : "Ví dụ: Đã kiểm toán và xác nhận số dư khớp sổ cái kép…"
                }
              />
              <div className="mt-1 text-[11px] text-slate-400">
                Độ dài hợp lệ từ 5 đến 500 ký tự.
              </div>
            </div>

            {lockDialog.lock ? (
              <Checkbox
                checked={alsoLockUserAccount}
                onChange={(e) => setAlsoLockUserAccount(e.target.checked)}
              >
                <span className="text-xs text-slate-700">
                  Đồng thời vô hiệu hóa tài khoản đăng nhập và thu hồi toàn bộ JWT/RefreshToken
                </span>
              </Checkbox>
            ) : (
              <Checkbox
                checked={alsoUnlockUserAccount}
                onChange={(e) => setAlsoUnlockUserAccount(e.target.checked)}
              >
                <span className="text-xs text-slate-700">
                  Đồng thời kích hoạt lại tài khoản đăng nhập (nếu tài khoản trước đó bị vô hiệu hóa cùng ví)
                </span>
              </Checkbox>
            )}

            {lockError && (
              <Alert
                type="error"
                showIcon
                icon={<AlertTriangle size={15} />}
                message="Không thể thực hiện"
                description={
                  <div className="space-y-2">
                    <p className="m-0">{lockError}</p>
                    {isBalanceMismatchError && (
                      <Button
                        size="small"
                        icon={<Scale size={13} />}
                        onClick={() => {
                          setLockDialog(null);
                          router.push("/admin?tab=ledger");
                        }}
                      >
                        Mở Kiểm toán Sổ cái
                      </Button>
                    )}
                  </div>
                }
              />
            )}
          </div>
        )}
      </Modal>

      {/* Modal Đóng băng / Mở đóng băng (PATCH /api/Wallets/admin/{id}/freeze) */}
      <Modal
        open={Boolean(freezeDialog)}
        onCancel={() => !freezeSubmitting && setFreezeDialog(null)}
        title={
          <span className="flex items-center gap-2 text-sm font-bold text-[#001743]">
            <Snowflake size={16} className="text-amber-600" />
            <span>
              {freezeDialog?.freeze ? "Đóng băng ví thủ công ([ADMIN_FREEZE])" : "Gỡ đóng băng thủ công ([ADMIN_FREEZE])"}
            </span>
          </span>
        }
        footer={[
          <Button
            key="cancel"
            disabled={freezeSubmitting}
            onClick={() => setFreezeDialog(null)}
          >
            Hủy
          </Button>,
          <Button
            key="confirm"
            type="primary"
            loading={freezeSubmitting}
            onClick={() => void handleConfirmFreeze()}
          >
            Xác nhận
          </Button>,
        ]}
      >
        {freezeDialog && (
          <div className="space-y-2 pt-2 text-xs text-slate-600">
            <p className="m-0">
              Bạn có chắc chắn muốn{" "}
              <strong>{freezeDialog.freeze ? "đóng băng" : "mở đóng băng"}</strong> ví của{" "}
              <strong className="text-[#001743]">
                {freezeDialog.wallet.fullName || freezeDialog.wallet.userName}
              </strong>
              ?
            </p>
            {freezeDialog.freeze ? (
              <p className="m-0 text-amber-700">
                Ở trạng thái đóng băng thủ công ([ADMIN_FREEZE]), người dùng bị chặn rút tiền, chặn đặt giá, chặn đăng ký mua và chặn tạo phiên bán mới (vẫn có thể nạp tiền). Trạng thái này không bị tự mở khi kết thúc phiên đấu giá khác.
              </p>
            ) : (
              <p className="m-0 text-slate-600">
                Nếu người dùng vẫn đang tham gia phiên đấu giá mua (ACTIVE) hoặc chờ thanh toán (PENDING_PAYMENT), hệ thống sẽ giữ trạng thái FROZEN nghiệp vụ cho tới bước ký hợp đồng.
              </p>
            )}
          </div>
        )}
      </Modal>

      {/* Modal Điều chỉnh số dư (POST /api/Wallets/admin/{id}/adjust-balance) */}
      <Modal
        open={Boolean(adjustDialog)}
        onCancel={() => !adjustSubmitting && setAdjustDialog(null)}
        title="Điều chỉnh số dư ví thủ công (TK 5010)"
        footer={[
          <Button
            key="cancel"
            disabled={adjustSubmitting}
            onClick={() => setAdjustDialog(null)}
          >
            Hủy
          </Button>,
          <Button
            key="confirm"
            type="primary"
            loading={adjustSubmitting}
            onClick={() => void handleConfirmAdjust()}
          >
            Xác nhận điều chỉnh
          </Button>,
        ]}
      >
        {adjustDialog && (
          <div className="space-y-3 pt-2 text-xs">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="font-bold text-[#001743]">
                {adjustDialog.fullName || adjustDialog.userName} (@{adjustDialog.userName})
              </div>
              <div className="mt-1 text-slate-500">
                Số dư khả dụng hiện tại:{" "}
                <strong>{formatVnd(adjustDialog.availableBalance)}</strong>
              </div>
            </div>

            <div>
              <div className="mb-1 font-semibold text-slate-700">
                Số tiền điều chỉnh (VNĐ — dương để cộng, âm để trừ)
              </div>
              <InputNumber
                className="w-full"
                value={adjustAmount}
                onChange={(val) => {
                  setAdjustAmount(val);
                  if (adjustError) setAdjustError("");
                }}
                placeholder="Ví dụ: 500000 hoặc -500000"
              />
            </div>

            <div>
              <div className="mb-1 font-semibold text-slate-700">Lý do điều chỉnh</div>
              <Input.TextArea
                rows={3}
                maxLength={500}
                value={adjustReason}
                onChange={(e) => {
                  setAdjustReason(e.target.value);
                  if (adjustError) setAdjustError("");
                }}
                placeholder="Ghi rõ lý do hạch toán điều chỉnh vào sổ cái…"
              />
            </div>

            {adjustError && <Alert type="error" showIcon message={adjustError} />}
          </div>
        )}
      </Modal>
    </div>
  );
}
