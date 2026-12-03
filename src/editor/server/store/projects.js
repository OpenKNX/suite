
import fs from 'node:fs';
import { linkedComIds } from '../../../shared/core/group-addresses.js';
import { KDF } from '../../../shared/server/vault.js';
import { createMasterSource } from '../../../shared/server/knx-master/master-source.js';
import { masterSourceOptions } from './read-safe.js';
import { adoptKnxprodMaster, adoptMasterBytes } from './knxprod-master-adopt.js';
import { createSnapshots } from './snapshots.js';
import { dataLayout } from '../../../shared/repo/data-layout.mjs';
import { StoreError } from './projects/base.js';
import { tamperedError, clearBuf } from './projects/io.js';
import { createEditLock } from './projects/edit-lock.js';
import { createIdleLock } from './projects/idle-lock.js';
import { createHistory } from './projects/history.js';
import { createAccess } from './projects/access.js';
import { createProjectView } from './projects/project-view.js';
import { createSummary } from './projects/summary.js';
import { createPassword } from './projects/password.js';
import { createCheckpoints } from './projects/checkpoints.js';
import { createCover } from './projects/cover.js';
import { createReadWrite } from './projects/read-write.js';
import { createLifecycle } from './projects/lifecycle.js';
import { createImportCopy } from './projects/import-copy.js';
import { createSchemaRaise } from './projects/schema-raise.js';
import { createLiftRunner } from './knxprod-lift-runner.js';
import { createProjectCatalog } from './projects/project-catalog.js';
import { createDevices } from './projects/devices.js';
import { createAppChange } from './projects/app-change.js';
import { createTopology } from './projects/topology-buildings.js';
import { createGroupAddresses } from './projects/group-addresses.js';
import { createLinks } from './projects/links.js';
import { createProgramming } from './projects/programming.js';
import { createRawData } from './projects/raw-data.js';
import { createEtsApps } from './projects/ets-apps.js';
import { createSecurity } from './projects/security.js';
import { createXmlRead } from './projects/xml-read.js';
import { createXmlWrite } from './projects/xml-write.js';
import { createZipNames } from './projects/zip-names.js';
import { createPrepare } from './projects/prepare.js';
import { XmlDocs } from './projects/xml-doc.js';
import { journalIdleMs } from './projects/journal.js';
import { createComFacts } from './projects/com-facts.js';
import { createComFactsRenew } from './projects/com-facts-renew.js';
import { ModelCache } from './projects/model-cache.js';
import { createModelDiskCache, modelDiskLimits, parserSum } from './projects/model-disk-cache.js';
import { READER_VERSION } from './projects/derive.js';

export { ID_RE, StoreError, newId, isId } from './projects/base.js';
export { rawPath, coverType } from './projects/io.js';
export { PROJECT_SCHEMA } from './projects/checks.js';

export function createProjects({ dataDir, catalog, linkedComs = (p, d) => linkedComIds(d), backup = () => ({}), masterFetch = null, kdf = KDF, now = Date.now, historyLimits = null, xmlWriteMode = process.env.OPENKNX_XML_WRITE_MODE || 'held', journalMs = journalIdleMs(), spliceStats = null, koStats = null, facts = {}, calcSpawn, modelDiskOpts = {}, liftWorker, heavyGate, liftRunner, linkHints = true } = {}) {
  if (!dataDir) throw new Error('createProjects: dataDir fehlt');
  const masterSource = createMasterSource({ fetch: masterFetch, ...masterSourceOptions(dataDir) });
  const ROOT = dataLayout(dataDir).editor.projects;
  fs.mkdirSync(ROOT, { recursive: true });

  const cache = new ModelCache();
  const diskLog = (e) => console.warn('Modell-Zwischenspeicher:', e?.message ?? e);
  const { parser: parserOpt, ...diskOpts } = modelDiskOpts;
  const diskMax = diskOpts.maxBytes ?? modelDiskLimits().maxBytes;
  const parser = 'parser' in modelDiskOpts ? parserOpt : diskMax > 0 ? parserSum({ log: diskLog }) : null;
  const modelDisk = createModelDiskCache({ dir: dataLayout(dataDir).editor.modelCache, versions: { reader: READER_VERSION, parser }, maxBytes: diskMax, log: diskLog, ...diskOpts });
  if (modelDisk.reason === 'noParserSum') diskLog('aus – die Fassung des Parsers ist unbekannt (weder beim Bauen eingesetzt noch aus den Quellen ermittelbar)');
  const dptCache = new Map();
  const dptBits = new Map();
  const couplerCaps = new Map();
  const masterCache = new Map();
  const rawCache = new Map();
  const infoCache = new Map();
  const openProjects = new Set();
  const writtenProjects = new Set();
  const i18nCache = new Map();
  const replacesCache = new Map();
  const appNamesCache = new Map();
  const reconstructableCache = new Map();
  const schemaCache = new Map();
  const ipConfigCache = new Map();
  const downloadPluginCache = new Map();
  const cloudConnectCache = new Map();
  const rfCache = new Map();
  const securityProxyCache = new Map();
  const segmentCouplerCache = new Map();
  const xmlFiles = new XmlDocs();
  const xmlMeta = new Map();
  const keys = new Map();
  const xmlEnds = new Map();
  const factsChecked = new Set();
  const rekeying = new Set();
  const restoring = new Set();
  const upgradeRun = { prj: null };
  const upgrading = new Set();
  const exporting = new Map();
  const copying = new Set();
  const editLocks = new Map();
  const koTable = { init: new WeakMap(), deps: new WeakMap(), model: new WeakMap(), warned: false };
  const histories = new Map();
  const reservedNames = new Set();
  const zipHealed = new Map();
  const prepareChecked = new Set();
  const prepareFailed = new Set();

  const ctx = {
    dataDir, catalog, linkedComs, backup, masterFetch, kdf, masterSource, ROOT,
    cache, modelDisk, dptCache, dptBits, couplerCaps, masterCache, rawCache, infoCache, openProjects, writtenProjects,
    i18nCache, replacesCache, appNamesCache, reconstructableCache, schemaCache, ipConfigCache, segmentCouplerCache, securityProxyCache, rfCache, downloadPluginCache, cloudConnectCache,
    xmlFiles, xmlMeta, xmlEnds, keys, factsChecked, rekeying, restoring, upgrading, exporting, copying,
    reservedNames, zipHealed, prepareChecked, prepareFailed, upgradeRun, editLocks, editNow: now, histories, koTable, historyLimits,
    journalMs,
    koStats,
    spliceStats,
    liftRunner: liftRunner ?? createLiftRunner({ ...(liftWorker && { workerFile: liftWorker }), ...(heavyGate && { gate: heavyGate }) }),
    calcSpawn,
    factsOpts: facts,
    linkHints,
    xmlWriteMode,
  };
  ctx.snapshots = createSnapshots({ dirOf: (prj) => ctx.dirOf(prj), StoreError, tampered: tamperedError, backup, clearBuf, exportBackup: (prj) => ctx.exportBackup(prj) });
  for (const create of [
    createEditLock,
    createIdleLock,
    createHistory,
    createAccess,
    createProjectView,
    createSummary,
    createPassword,
    createCheckpoints,
    createCover,
    createReadWrite,
    createLifecycle,
    createImportCopy,
    createSchemaRaise,
    createProjectCatalog,
    createDevices,
    createAppChange,
    createTopology,
    createGroupAddresses,
    createComFacts,
    createComFactsRenew,
    createLinks,
    createProgramming,
    createRawData,
    createEtsApps,
    createSecurity,
    createXmlRead,
    createXmlWrite,
    createZipNames,
    createPrepare,
  ]) Object.assign(ctx, create(ctx));

  const {
    removeStaleStages, getGroupAddresses, addGroupAddress, updateGroupAddress, copyGroupAddress, moveGroupAddress, guardedBatch, removeGroupAddress,
    guarded, setGroupAddressStyle, groupAddressAssociations, groupAddressLengths, groupAddressReferences, importGroupAddresses, planGroupAddressImport, linkDevice, unlinkDevice, moveLink, batchLinks,
    listDpts, getBuildings, addSpace, updateSpace, removeSpace, fx, deviceChannelList, groupObjectNumbers, getTopology, addArea,
    updateArea, removeArea, addLine, updateLine, removeLine, addSegment, updateSegment, removeSegment, exists, listProjects, createProject, ensureMaster, getProject, readProjectShared, updateProject, addTodo,
    updateTodo, removeTodo, removeProject, duplicateProject, stageImport, findByEtsId, importPlan, assertOverwriteAllowed, uniqueCopyName,
    newEtsProjectId, exportPaths, lockState, unlockProject, lockProject, setPassword, zipPassword, getCover, setCover, coverTag, listCatalog,
    getCatalogEntry, catalogHardware, addToCatalog, removeFromCatalog, cleanupCatalog, catalogToGlobal, getProduct, localizedTemplate, listDevices, getDevice, addDevice,
    updateDevice, certificateList, importKeyring, addDeviceCertificate, addProjectCertificate, removeDeviceCertificate, secureImpact, secureAccess, blockingProxies, secureCouplerAccess, proxyFacts, interfaceAccessOfAsync, warmInterfaceAccess, cloudDevices, deviceSerials, cloudToolKey, cloudTunnelAccess, monitorKeys, groupSendTargets, getDevicePasswords, backboneKeyOf, backboneSecureOf, backboneModeOf, duplicateDevice, getDeviceState, putDeviceState, previewApplication, updateDeviceCom, updateDeviceTunnel, updateTunnelGroups, getTunnelPassword, tunnelUserOfSlot, listEtsApps, listAttachments, attachmentFile, addAttachment, removeAttachment, setAttachmentComment, etsAppIcon,
    memoryTarget, infoTarget, programInputs, getImage, setLoaded, routerApduOf, hasDeviceAt, segmentCouplers, rememberRouterApdu, hasLine, backboneAddresses, backboneConnection, backboneMulticast,
    rememberDeviceApdu, rememberDeviceApdus, reconstructDevice, reconstructDeviceCalc, removeDevice, changeApplication, changeApplicationCalc, previewApplicationCalc, raiseSchema, raiseCheck, upgradeEts6, beginExport,
    listSnapshots, createBackup, backupFile, removeBackup, removeCheckpoint, restoreSnapshot, runScheduled, settlePrune, checkpoint, noteClosed, closedFor, closedError, acquireEdit, heartbeatEdit, releaseEdit, guardEdit, isHolderOrFree, editHolder, touchActivity, idleSweep, activityNow,
    historyScope, historyExit, historyList, historyUndo, historyRedo, historyGoto, historyClear, historyIdle, historyStats, historyState, historyRecordXml, getProjectView, putProjectView,
    preparePlan, runPrepare, upgradeLockError, workLockError, foreignWork, acquireWork, finishRekey,
  } = ctx;

  removeStaleStages();

  const api = {
    getGroupAddresses, addGroupAddress, updateGroupAddress, copyGroupAddress, moveGroupAddress, removeGroupAddress: guardedBatch('removeGroupAddress', removeGroupAddress),
    setGroupAddressStyle: guarded('groupStyle', setGroupAddressStyle), groupAddressAssociations, groupAddressLengths, groupAddressReferences,
    importGroupAddresses: guarded('importGroupAddresses', importGroupAddresses), planGroupAddressImport, linkDevice, unlinkDevice, moveLink, batchLinks, listDpts,
    getBuildings, addSpace, updateSpace, removeSpace: guarded('removeSpace', removeSpace), ...fx, deviceChannelList, groupObjectNumbers,
    removeFunction: guarded('removeFunction', fx.removeFunction), removeTrade: guarded('removeTrade', fx.removeTrade),
    getTopology, addArea, updateArea, removeArea: guarded('removeArea', removeArea), addLine, updateLine, removeLine: guarded('removeLine', removeLine),
    addSegment, updateSegment, removeSegment: guarded('removeSegment', removeSegment),
    masterSource, adoptKnxprodMaster: (buffer, opts) => adoptKnxprodMaster(masterSource, buffer, opts), adoptMaster: (data, opts) => adoptMasterBytes(masterSource, data, opts), exists, listProjects, createProject, ensureMaster, getProject, readProjectShared, updateProject, addTodo, updateTodo, removeTodo, removeProject, duplicateProject, stageImport, removeStaleStages, findByEtsId, importPlan, assertOverwriteAllowed, uniqueCopyName, newEtsProjectId, exportPaths,
    lockState, unlockProject, lockProject, setPassword, zipPassword, getCover, setCover, coverTag,
    listCatalog, getCatalogEntry, catalogHardware, addToCatalog: guarded('importCatalog', addToCatalog), removeFromCatalog: guardedBatch('removeCatalogEntry', removeFromCatalog),
    cleanupCatalog: guarded('removeCatalogEntry', cleanupCatalog), catalogToGlobal, getProduct, localizedTemplate,
    listDevices, getDevice, addDevice, updateDevice, certificateList, importKeyring, addDeviceCertificate, addProjectCertificate, removeDeviceCertificate, secureImpact, secureAccess, blockingProxies, secureCouplerAccess, proxyFacts, interfaceAccessOfAsync, warmInterfaceAccess, cloudDevices, deviceSerials, cloudToolKey, cloudTunnelAccess, monitorKeys, groupSendTargets, getDevicePasswords, backboneKeyOf, backboneSecureOf, backboneModeOf, duplicateDevice, getDeviceState, putDeviceState, previewApplication,
    updateDeviceCom, updateDeviceTunnel, updateTunnelGroups, getTunnelPassword, tunnelUserOfSlot, listEtsApps, listAttachments, attachmentFile, addAttachment, setAttachmentComment,
    removeAttachment: guarded('removeAttachment', removeAttachment), etsAppIcon, memoryTarget, infoTarget, programInputs, getImage, setLoaded, routerApduOf, hasDeviceAt, segmentCouplers, rememberRouterApdu, hasLine, backboneAddresses, backboneConnection, backboneMulticast, rememberDeviceApdu, rememberDeviceApdus, reconstructDevice, reconstructDeviceCalc,
    removeDevice: guardedBatch('removeDevice', removeDevice), changeApplication: guarded('changeApplication', changeApplication),
    changeApplicationCalc: (prj, dev, body, opts, change = guarded('changeApplication', changeApplication)) => changeApplicationCalc(prj, dev, body, opts, change), previewApplicationCalc,
    upgradeSchema: raiseSchema, upgradeCheck: raiseCheck, upgradeEts6, beginExport, listSnapshots, createBackup, backupFile, removeBackup, removeCheckpoint, restoreSnapshot,
    runScheduled, settlePrune, checkpoint, noteClosed, closedFor, closedError, acquireEdit, heartbeatEdit, releaseEdit, guardEdit, isHolderOrFree, editHolder, touchActivity, idleSweep, activityNow,
    historyScope, historyExit, historyList, historyUndo, historyRedo, historyGoto, historyClear, historyIdle, historyStats, historyState, historyRecordXml, getProjectView, putProjectView,
    preparePlan, runPrepare, upgradeLockError, workLockError, foreignWork, acquireWork, finishRekey,
    runLiftJob: (job) => ctx.liftRunner.run(job),
  };
  api.modelDisk = modelDisk;
  Object.assign(api, { settleFacts: ctx.settleFacts, factsPending: ctx.factsPending, comFactsStats: ctx.comFactsStats, factsPendingOf: ctx.factsPendingOf });
  ctx.api = api;
  return api;
}
