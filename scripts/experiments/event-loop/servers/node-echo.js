require('net').createServer(s => s.on('data', d => s.write(d))).listen(9900);
