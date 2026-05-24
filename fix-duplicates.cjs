const fs = require('fs');
const path = require('path');
const filePath = path.join('D:\\fleetfrsystem-133b4f13\\src\\store\\FleetContext.tsx');
let content = fs.readFileSync(filePath, 'utf8');

// 1. Remove old duplicate definitions: deleteVehicle through addAttachment (fire-and-forget versions)
// These are the old synchronous versions that appear AFTER the new async versions

const oldDupStartMarker = '    deleteVehicle: (id) => {';
const oldDupEndMarker = '    addAttachmentGroup: (caseId, atts, caption) => {';

const startIdx = content.indexOf(oldDupStartMarker);
const endIdx = content.indexOf(oldDupEndMarker);

console.log(`Old duplicate start at index ${startIdx}, end at ${endIdx}`);

if (startIdx === -1) {
  console.log('ERROR: Could not find old deleteVehicle definition');
  process.exit(1);
}

if (endIdx === -1) {
  console.log('ERROR: Could not find addAttachmentGroup definition');
  process.exit(1);
}

// Remove from the start of old deleteVehicle to just before addAttachmentGroup
const before = content.substring(0, startIdx);
const after = content.substring(endIdx);
content = before + after;

console.log('Removed old duplicate definitions (deleteVehicle through addAttachment)');

// Save intermediate state
fs.writeFileSync(filePath, content, 'utf8');
console.log('Step 1: Written intermediate file');

// 2. Now upgrade upsertInspection and deleteInspection
// Find the old fire-and-forget versions

const upsertStartMarker = '    upsertInspection: (inspection) => {';
const upsertIdx = content.indexOf(upsertStartMarker);

console.log(`upsertInspection at index ${upsertIdx}`);

if (upsertIdx === -1) {
  console.log('ERROR: Could not find old upsertInspection');
  process.exit(1);
}

// Replace upsertInspection
const oldUpsert = content.substring(upsertIdx, upsertIdx + 950); // Approximate length
const newUpsert = `    upsertInspection: async (inspection) => {
      const actor = getCurrentActor();
      const isNew = !stateRef.current.inspections.find((i) => i.id === inspection.id);
      const next: WeeklyInspection = {
        ...inspection,
        updatedAt: new Date().toISOString(),
        createdBy: isNew && actor
          ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl }
          : inspection.createdBy,
      };
      dispatch({ type: "UPSERT_INSPECTION", payload: next });
      trackMutation();
      try {
        const { error }: any = await supabase
          .from("weekly_inspections")
          .upsert(inspectionToRow(next), { onConflict: "id" });
        if (error) throw error;
        logActivity({ action: isNew ? "inspection.uploaded" : "inspection.renewed", entityType: "vehicle", entityId: inspection.vehicleId, metadata: { inspectionId: inspection.id, weekStart: inspection.weekStart, statusId: inspection.statusId } });
      } catch (e) {
        logErr("upsert weekly_inspection", e);
        dispatch({ type: "DELETE_INSPECTION", payload: next.id });
      } finally {
        completeMutation();
      }
    },`;

// Find the actual start - need to find the exact beginning of the old function
const oldUpsertMatch = content.match(/    upsertInspection: \(inspection\) => \{[\s\S]*?\n    deleteInspection:/);
if (oldUpsertMatch) {
  const actualOldUpsert = oldUpsertMatch[0].replace('\n    deleteInspection:', '');
  content = content.replace(actualOldUpsert, newUpsert);
  console.log('Replaced upsertInspection');
}

// Replace deleteInspection
const oldDeleteInsp = content.match(/    deleteInspection: \(id\) => \{[\s\S]*?\n    setInspectionStatuses:/);
if (oldDeleteInsp) {
  const actualOldDeleteInsp = oldDeleteInsp[0].replace('\n    setInspectionStatuses:', '');
  const newDeleteInsp = `    deleteInspection: async (id) => {
      const insp = stateRef.current.inspections.find((i) => i.id === id);
      const paths = collectPaths(insp?.attachments);
      dispatch({ type: "DELETE_INSPECTION", payload: id });
      trackMutation();
      try {
        const { error }: any = await supabase
          .from("weekly_inspections")
          .delete()
          .eq("id", id);
        if (error) throw error;
        await cleanupStorage(paths);
        if (insp)
          logActivity({ action: "inspection.deleted", entityType: "vehicle", entityId: insp.vehicleId, metadata: { inspectionId: id, weekStart: insp.weekStart } });
      } catch (e) {
        logErr("delete weekly_inspection", e);
        if (insp) dispatch({ type: "UPSERT_INSPECTION", payload: insp });
      } finally {
        completeMutation();
      }
    },`;
  content = content.replace(actualOldDeleteInsp, newDeleteInsp);
  console.log('Replaced deleteInspection');
}

// 3. Upgrade addShop, updateShop, deleteShop
const addShopMatch = content.match(/    addShop: \(data\) => \{[\s\S]*?\n    updateShop:/);
if (addShopMatch) {
  const actualAddShop = addShopMatch[0].replace('\n    updateShop:', '');
  const newAddShop = `    addShop: async (data) => {
      const actor = getCurrentActor();
      const shop: Shop = {
        ...data,
        id: uuid(),
        createdAt: new Date().toISOString(),
        createdBy: actor ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl } : undefined,
      };
      dispatch({
        type: "LOAD_STATE",
        payload: { shops: [...stateRef.current.shops, shop] },
      });
      trackMutation();
      try {
        const { error }: any = await supabase
          .from("shops")
          .insert({
            id: shop.id,
            name: shop.name,
            logo_url: shop.logoUrl || null,
            address: shop.address || null,
            state: shop.state || null,
            city: shop.city || null,
            phone: shop.phone || null,
            email: shop.email || null,
            hourly_rate: shop.hourlyRate ?? null,
            discount_notes: shop.discountNotes || null,
            internal_notes: shop.internalNotes || null,
            status: shop.status,
            services: shop.services || [],
            attachments: shop.attachments || [],
            created_by: shop.createdBy || null,
          });
        if (error) throw error;
        logActivity({ action: "shop.created", entityType: "shop", entityId: shop.id, metadata: { name: shop.name } });
      } catch (e) {
        logErr("insert shop", e);
        dispatch({
          type: "LOAD_STATE",
          payload: { shops: stateRef.current.shops.filter((s) => s.id !== shop.id) },
        });
      } finally {
        completeMutation();
      }
      return shop;
    },`;
  content = content.replace(actualAddShop, newAddShop);
  console.log('Replaced addShop');
}

const updateShopMatch = content.match(/    updateShop: \(shop\) => \{[\s\S]*?\n    deleteShop:/);
if (updateShopMatch) {
  const actualUpdateShop = updateShopMatch[0].replace('\n    deleteShop:', '');
  const newUpdateShop = `    updateShop: async (shop) => {
      const actor = getCurrentActor();
      const existing = stateRef.current.shops.find((s) => s.id === shop.id);
      const updatedShop = {
        ...shop,
        updatedAt: new Date().toISOString(),
        updatedBy: actor ? { id: actor.id, displayName: actor.snapshot.displayName, avatarUrl: actor.snapshot.avatarUrl } : undefined,
      };
      dispatch({
        type: "LOAD_STATE",
        payload: {
          shops: stateRef.current.shops.map((s) => (s.id === shop.id ? updatedShop : s)),
        },
      });
      trackMutation();
      try {
        const { error }: any = await supabase
          .from("shops")
          .update({
            name: updatedShop.name,
            logo_url: updatedShop.logoUrl || null,
            address: updatedShop.address || null,
            state: updatedShop.state || null,
            city: updatedShop.city || null,
            phone: updatedShop.phone || null,
            email: updatedShop.email || null,
            hourly_rate: updatedShop.hourlyRate ?? null,
            discount_notes: updatedShop.discountNotes || null,
            internal_notes: updatedShop.internalNotes || null,
            status: updatedShop.status,
            services: updatedShop.services || [],
            attachments: updatedShop.attachments || [],
            updated_by: updatedShop.updatedBy || null,
            updated_at: updatedShop.updatedAt,
          })
          .eq("id", shop.id);
        if (error) throw error;
        logActivity({ action: "shop.updated", entityType: "shop", entityId: shop.id, metadata: { name: shop.name } });
      } catch (e) {
        logErr("update shop", e);
        if (existing) {
          dispatch({
            type: "LOAD_STATE",
            payload: { shops: stateRef.current.shops.map((s) => (s.id === shop.id ? existing : s)) },
          });
        }
      } finally {
        completeMutation();
      }
    },`;
  content = content.replace(actualUpdateShop, newUpdateShop);
  console.log('Replaced updateShop');
}

const deleteShopMatch = content.match(/    deleteShop: async \(id: string\) => \{[\s\S]*?\n    addCaseShop:/);
if (deleteShopMatch) {
  const actualDeleteShop = deleteShopMatch[0].replace('\n    addCaseShop:', '');
  const newDeleteShop = `    deleteShop: async (id: string) => {
      const existing = stateRef.current.shops.find((s) => s.id === id);
      dispatch({
        type: "LOAD_STATE",
        payload: {
          shops: stateRef.current.shops.filter((s) => s.id !== id),
          caseShops: stateRef.current.caseShops.filter((cs) => cs.shopId !== id),
        },
      });
      trackMutation();
      try {
        const { error } = await supabase.from("shops").delete().eq("id", id);
        if (error) throw error;
        logActivity({ action: "shop.deleted", entityType: "shop", entityId: id });
      } catch (e) {
        logErr("delete shop", e);
        if (existing) {
          dispatch({
            type: "LOAD_STATE",
            payload: {
              shops: [...stateRef.current.shops, existing],
            },
          });
        }
      } finally {
        completeMutation();
      }
    },`;
  content = content.replace(actualDeleteShop, newDeleteShop);
  console.log('Replaced deleteShop');
}

fs.writeFileSync(filePath, content, 'utf8');
console.log('All changes applied successfully!');
