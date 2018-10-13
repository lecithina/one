#!/usr/bin/env node
"use strict";const Instance=require("../lib/instance.js"),StorageStatistics=require("../lib/storage-statistics.js"),directory=process.argv[2];directory||(console.log("\nUsage: ./tools/storage-statistics.js [path]\n\nExample: ./tools/storage-statistics.js /C/ONE/\n"),process.exit(0));const run=async function(){await Instance.init({email:"foo@bar.com",instanceName:"Dontcare",directory:directory});const a=await StorageStatistics.storageObjectsOverview(),b=a.nrUnfinishedPlans;let c=`
Total nr. of files: ${a.nrFiles}

Nr. of objects by type:

${Object.keys(a.typeCounts).sort().map(b=>"  "+b+": "+a.typeCounts[b]).join("\n")}

Nr. of unfinished Plans: ${b.length}
`;0<b.length&&(c+="\nHashes of unfinished Plan objects:\n"+JSON.stringify(b,null,4)),console.log(c)};run().catch(console.error);