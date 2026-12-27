
export const propertyExtOf = (model) => /^(1|true)$/i.test(String(model?.options?.SupportsExtendedPropertyServices ?? ''));

export const secureBcu1Mask = (mask, propertyExt) => mask === 0x0012 && propertyExt === true;
