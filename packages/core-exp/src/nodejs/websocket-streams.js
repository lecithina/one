// @flow
'use strict';

/**
 * @module
 * @author Michael Hasenstein <hasenstein@yahoo.com>
 * @copyright REFINIO GmbH 2017
 * @license CC-BY-NC-SA-2.5; portions MIT License
 * @version 0.0.1
 */

import type {SHA256Hash} from '../object-recipes';
import type {FileCreationResult, ObjectCreationStatus} from '../storage';

const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const StorageBase = require('./storage-base.js');
const StorageBaseCommon = require('../storage-base-common.js');

