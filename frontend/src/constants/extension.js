/* global __EXTENSION_VERSION__, __EXTENSION_NAME__, __EXTENSION_DESCRIPTION__ */
import extensionMeta from './extensionMeta.json';

export const EXTENSION_VERSION =
  typeof __EXTENSION_VERSION__ !== 'undefined'
    ? __EXTENSION_VERSION__
    : extensionMeta.version;

export const EXTENSION_NAME =
  typeof __EXTENSION_NAME__ !== 'undefined'
    ? __EXTENSION_NAME__
    : extensionMeta.name;

export const EXTENSION_DESCRIPTION =
  typeof __EXTENSION_DESCRIPTION__ !== 'undefined'
    ? __EXTENSION_DESCRIPTION__
    : extensionMeta.description;

export const EXTENSION_DOWNLOAD_PATH = '/downloads/CareerTrack-Extension.zip';
export const EXTENSION_ZIP_FILENAME = 'CareerTrack-Extension.zip';
