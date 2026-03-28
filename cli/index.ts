#!/usr/bin/env node

import { createCli } from "./create-cli.js";

void createCli().parseAsync(process.argv);
