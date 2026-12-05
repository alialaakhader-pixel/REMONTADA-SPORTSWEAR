const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('remontadaDesktop', {
  platform: process.platform,
  appName: 'REMONTADA POS',
  init: () => ipcRenderer.invoke('pos:init'),
  authorize: () => ipcRenderer.invoke('pos:authorize'),
  saveOfflineCredentials: (data) => ipcRenderer.invoke('pos:save-offline-credentials', data),
  offlineInfo: () => ipcRenderer.invoke('pos:offline-info'),
  verifyOfflinePassword: (password) => ipcRenderer.invoke('pos:verify-offline-password', password),
  logout: () => ipcRenderer.invoke('pos:logout'),
  replaceCatalog: (data) => ipcRenderer.invoke('pos:replace-catalog', data),
  createSale: (payload) => ipcRenderer.invoke('pos:create-sale', payload),
  addStock: (payload) => ipcRenderer.invoke('pos:add-stock', payload),
  saveProduct: (payload) => ipcRenderer.invoke('pos:save-product', payload),
  adjustStock: (payload) => ipcRenderer.invoke('pos:adjust-stock', payload),
  returnSaleItem: (payload) => ipcRenderer.invoke('pos:return-sale-item', payload),
  updateSaleCustomer: (payload) => ipcRenderer.invoke('pos:update-sale-customer', payload),
  updateSaleItem: (payload) => ipcRenderer.invoke('pos:update-sale-item', payload),
  addSaleItem: (payload) => ipcRenderer.invoke('pos:add-sale-item', payload),
  setSaleDiscount: (payload) => ipcRenderer.invoke('pos:set-sale-discount', payload),
  saleEdits: (saleId) => ipcRenderer.invoke('pos:sale-edits', saleId),
  invoices: (opts) => ipcRenderer.invoke('pos:invoices', opts),
  saveClosing: (payload) => ipcRenderer.invoke('pos:save-closing', payload),
  closings: (opts) => ipcRenderer.invoke('pos:closings', opts),
  deleteSaleItem: (payload) => ipcRenderer.invoke('pos:delete-sale-item', payload),
  updateExpense: (payload) => ipcRenderer.invoke('pos:update-expense', payload),
  addExpense: (payload) => ipcRenderer.invoke('pos:add-expense', payload),
  pending: () => ipcRenderer.invoke('pos:pending'),
  markSynced: (id) => ipcRenderer.invoke('pos:mark-synced', id),
  syncError: (data) => ipcRenderer.invoke('pos:sync-error', data),
  addCustomerPayment: (payload) => ipcRenderer.invoke('pos:customer-payment', payload),
  listPrinters: () => ipcRenderer.invoke('pos:list-printers'),
  printReceipt: (data) => ipcRenderer.invoke('pos:print-receipt', data),
  monthHistory: (range) => ipcRenderer.invoke('pos:month-history', range),
  backupExport: () => ipcRenderer.invoke('pos:backup-export'),
  checkForUpdates: () => ipcRenderer.invoke('app:check-for-updates'),
  netDiag: () => ipcRenderer.invoke('app:net-diag'),
  installUpdate: () => ipcRenderer.invoke('app:install-update'),
  onUpdateStatus: (callback) => {
    const handler = (_event, status) => callback(status);
    ipcRenderer.on('app:update-status', handler);
    return () => ipcRenderer.removeListener('app:update-status', handler);
  }
});
